import { Prisma } from "@/generated/prisma/client";
import { databaseNotConfigured } from "@/lib/api-error";
import { fetchBcvRate } from "@/lib/bcv-rate";
import { guardSession } from "@/lib/http";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";
import { z } from "zod";

const settleSchema = z.object({
  bankAccountId: z.string().trim().max(30).nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }
  const denied = await guardSession(request);
  if (denied) return denied;

  const { id } = await context.params;
  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = settleSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Datos inválidos." }, { status: 400 });
  }

  const bankAccountId = parsed.data.bankAccountId || null;
  let bcvRate: string | null = null;
  if (bankAccountId) {
    try {
      bcvRate = (await fetchBcvRate()).rate;
    } catch {
      bcvRate = null;
    }
  }

  try {
    const { prisma, companyId } = await getRequestTenantPrisma(request);
    const rateDec = bcvRate && Number(bcvRate) > 0 ? new Prisma.Decimal(bcvRate) : null;

    await prisma.$transaction(async (tx) => {
      const expense = await tx.expense.findFirst({ where: { id } });
      if (!expense) throw new Error("NOT_FOUND");
      const remainingUsd = Prisma.Decimal.max(0, expense.amountUsd.minus(expense.paidUsd));

      if (bankAccountId && remainingUsd.gt(0)) {
        const account = await tx.bankAccount.findFirst({
          where: { id: bankAccountId, active: true },
        });
        if (!account) throw new Error("ACCOUNT_NOT_FOUND");
        let debit = remainingUsd;
        if (account.currency === "VES") {
          if (!rateDec) throw new Error("RATE_UNAVAILABLE");
          debit = remainingUsd.mul(rateDec).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
        }
        if (account.balance.lt(debit)) throw new Error("INSUFFICIENT_FUNDS");

        await tx.bankAccount.update({
          where: { id: account.id },
          data: {
            balance: account.balance.minus(debit),
            movements: {
              create: {
                companyId,
                type: "OUT",
                amount: debit,
                commission: new Prisma.Decimal(0),
                exchangeRate: rateDec,
                performedBy: "Usuario",
                note: `Pago de gasto: ${expense.name}`,
              },
            },
          },
        });
      }

      await tx.expense.update({
        where: { id: expense.id },
        data: {
          status: "PAID",
          paidUsd: expense.amountUsd,
          ...(bankAccountId ? { bankAccountId } : {}),
        },
      });
    });

    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "NOT_FOUND") {
        return Response.json({ error: "Gasto no encontrado." }, { status: 404 });
      }
      if (error.message === "ACCOUNT_NOT_FOUND") {
        return Response.json({ error: "Cuenta bancaria no disponible." }, { status: 404 });
      }
      if (error.message === "RATE_UNAVAILABLE") {
        return Response.json({ error: "No se pudo consultar la tasa BCV." }, { status: 503 });
      }
      if (error.message === "INSUFFICIENT_FUNDS") {
        return Response.json({ error: "Saldo insuficiente en la cuenta bancaria." }, { status: 400 });
      }
    }
    console.error("PATCH /api/expenses/[id] failed", error);
    return Response.json({ error: "No se pudo actualizar el gasto." }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }
  const denied = await guardSession(request);
  if (denied) return denied;

  const { id } = await context.params;
  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const existing = await prisma.expense.findFirst({ where: { id }, select: { id: true } });
    if (!existing) {
      return Response.json({ error: "Gasto no encontrado." }, { status: 404 });
    }
    await prisma.expense.delete({ where: { id } });
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("DELETE /api/expenses/[id] failed", error);
    return Response.json({ error: "No se pudo eliminar el gasto." }, { status: 500 });
  }
}
