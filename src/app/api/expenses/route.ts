import { Prisma } from "@/generated/prisma/client";
import { databaseNotConfigured } from "@/lib/api-error";
import { fetchBcvRate } from "@/lib/bcv-rate";
import { guardSession } from "@/lib/http";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";
import { z } from "zod";

const querySchema = z.object({
  month: z.coerce.number().int().min(1).max(12).optional(),
  year: z.coerce.number().int().min(2000).max(9999).optional(),
  search: z.string().trim().max(100).default(""),
});

const createExpenseSchema = z.object({
  type: z.enum(["FIXED", "VARIABLE"]).default("VARIABLE"),
  status: z.enum(["PAID", "PENDING"]).default("PAID"),
  name: z.string().trim().min(1, "El nombre del gasto es obligatorio.").max(160),
  description: z.string().trim().max(255).nullable().optional(),
  amountUsd: z.coerce
    .number()
    .finite()
    .positive("El monto del gasto debe ser mayor que cero.")
    .max(1_000_000_000),
  paidUsd: z.coerce.number().finite().min(0).max(1_000_000_000).optional(),
  expenseDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  bankAccountId: z.string().trim().max(30).nullable().optional(),
});

export async function GET(request: Request) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }
  const denied = await guardSession(request);
  if (denied) return denied;

  const parsed = querySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams.entries()),
  );
  if (!parsed.success) {
    return Response.json({ error: "Los filtros enviados no son válidos." }, { status: 400 });
  }

  const now = new Date();
  const year = parsed.data.year ?? now.getUTCFullYear();
  const month = parsed.data.month ?? now.getUTCMonth() + 1;
  const search = parsed.data.search;

  const from = new Date(Date.UTC(year, month - 1, 1));
  const to = new Date(Date.UTC(year, month, 1));
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  try {
    const { prisma } = await getRequestTenantPrisma(request);

    const expenses = await prisma.expense.findMany({
      where: {
        expenseDate: { gte: from, lt: to },
        ...(search
          ? {
              OR: [
                { name: { contains: search } },
                { description: { contains: search } },
              ],
            }
          : {}),
      },
      include: {
        bankAccount: { select: { id: true, name: true, currency: true } },
      },
      orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
    });

    let fixedTotal = new Prisma.Decimal(0);
    let variableTotal = new Prisma.Decimal(0);

    const serialized = expenses.map((e) => {
      if (e.type === "FIXED") fixedTotal = fixedTotal.plus(e.amountUsd);
      else variableTotal = variableTotal.plus(e.amountUsd);

      const unpaid = Prisma.Decimal.max(0, e.amountUsd.minus(e.paidUsd));
      const due = e.dueDate ? new Date(e.dueDate) : null;
      const daysRemaining = due ? Math.floor((due.getTime() - today.getTime()) / 86_400_000) : null;

      return {
        id: e.id,
        type: e.type,
        status: e.status,
        name: e.name,
        description: e.description,
        amountUsd: e.amountUsd.toFixed(2),
        paidUsd: e.paidUsd.toFixed(2),
        unpaidUsd: unpaid.toFixed(2),
        expenseDate: e.expenseDate.toISOString(),
        dueDate: e.dueDate ? e.dueDate.toISOString().slice(0, 10) : null,
        daysRemaining,
        bankAccount: e.bankAccount,
      };
    });

    return Response.json(
      {
        month,
        year,
        summary: {
          totalUsd: fixedTotal.plus(variableTotal).toFixed(2),
          fixedUsd: fixedTotal.toFixed(2),
          variableUsd: variableTotal.toFixed(2),
        },
        fixed: serialized.filter((e) => e.type === "FIXED"),
        variable: serialized.filter((e) => e.type === "VARIABLE"),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("GET /api/expenses failed", error);
    return Response.json({ error: "No se pudieron cargar los gastos." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }
  const denied = await guardSession(request);
  if (denied) return denied;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "El cuerpo de la solicitud debe ser JSON válido." }, { status: 400 });
  }

  const parsed = createExpenseSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Los datos del gasto no son válidos." },
      { status: 400 },
    );
  }

  const { type, status, name, description, amountUsd, paidUsd, expenseDate, dueDate, bankAccountId } =
    parsed.data;

  const amountDec = new Prisma.Decimal(amountUsd.toFixed(2));
  const resolvedPaidDec =
    status === "PAID"
      ? amountDec
      : new Prisma.Decimal(Math.min(amountUsd, paidUsd ?? 0).toFixed(2));

  let bcvRate: string | null = null;
  if (bankAccountId && resolvedPaidDec.gt(0)) {
    try {
      bcvRate = (await fetchBcvRate()).rate;
    } catch {
      bcvRate = null;
    }
  }

  try {
    const { prisma, companyId } = await getRequestTenantPrisma(request);
    const rateDec = bcvRate && Number(bcvRate) > 0 ? new Prisma.Decimal(bcvRate) : null;

    const created = await prisma.$transaction(async (tx) => {
      if (bankAccountId && resolvedPaidDec.gt(0)) {
        const account = await tx.bankAccount.findFirst({
          where: { id: bankAccountId, active: true },
        });
        if (!account) {
          throw new Error("ACCOUNT_NOT_FOUND");
        }

        let debitAmount = resolvedPaidDec;
        if (account.currency === "VES") {
          if (!rateDec) throw new Error("RATE_UNAVAILABLE");
          debitAmount = resolvedPaidDec
            .mul(rateDec)
            .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
        }

        if (account.balance.lt(debitAmount)) {
          throw new Error("INSUFFICIENT_FUNDS");
        }

        await tx.bankAccount.update({
          where: { id: account.id },
          data: {
            balance: account.balance.minus(debitAmount),
            movements: {
              create: {
                companyId,
                type: "OUT",
                amount: debitAmount,
                commission: new Prisma.Decimal(0),
                exchangeRate: rateDec,
                performedBy: "Usuario",
                note: `Gasto ${type === "FIXED" ? "fijo" : "variable"}: ${name}`,
              },
            },
          },
        });
      }

      const parsedExpenseDate = expenseDate
        ? new Date(`${expenseDate}T12:00:00.000Z`)
        : new Date();
      const parsedDueDate = dueDate ? new Date(`${dueDate}T00:00:00.000Z`) : null;

      return tx.expense.create({
        data: {
          companyId,
          bankAccountId: bankAccountId || null,
          type,
          status: resolvedPaidDec.gte(amountDec) ? "PAID" : "PENDING",
          name,
          description: description || null,
          amountUsd: amountDec,
          paidUsd: resolvedPaidDec,
          paymentDay: parsedDueDate ? parsedDueDate.getUTCDate() : parsedExpenseDate.getUTCDate(),
          expenseDate: parsedExpenseDate,
          dueDate: parsedDueDate,
        },
      });
    });

    return Response.json({ expense: { id: created.id, name: created.name } }, { status: 201 });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "ACCOUNT_NOT_FOUND") {
        return Response.json({ error: "La cuenta bancaria seleccionada no está disponible." }, { status: 404 });
      }
      if (error.message === "RATE_UNAVAILABLE") {
        return Response.json({ error: "No se pudo consultar la tasa BCV para descontar en bolívares." }, { status: 503 });
      }
      if (error.message === "INSUFFICIENT_FUNDS") {
        return Response.json({ error: "Saldo insuficiente en la cuenta bancaria seleccionada." }, { status: 400 });
      }
    }
    console.error("POST /api/expenses failed", error);
    return Response.json({ error: "No se pudo registrar el gasto." }, { status: 500 });
  }
}
