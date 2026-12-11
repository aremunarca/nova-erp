import { Prisma } from "@/generated/prisma/client";
import { databaseNotConfigured } from "@/lib/api-error";
import { guardSession } from "@/lib/http";
import { bankMovementCreateSchema } from "@/lib/bank-accounts-schema";
import { fetchBcvRate } from "@/lib/bcv-rate";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }
  const denied = await guardSession(request);
  if (denied) return denied;

  const { id } = await context.params;
  const sp = new URL(request.url).searchParams;
  const from = sp.get("from");
  const to = sp.get("to");

  const createdAt: Prisma.DateTimeFilter = {};
  if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) createdAt.gte = new Date(`${from}T00:00:00.000Z`);
  if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) createdAt.lte = new Date(`${to}T23:59:59.999Z`);

  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const movements = await prisma.bankMovement.findMany({
      where: {
        bankAccountId: id,
        ...(Object.keys(createdAt).length ? { createdAt } : {}),
      },
      include: { bankAccount: { select: { name: true, currency: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    return Response.json({
      movements: movements.map((m) => ({
        id: m.id,
        accountName: m.bankAccount.name,
        currency: m.bankAccount.currency,
        type: m.type,
        amount: m.amount.toFixed(2),
        exchangeRate: m.exchangeRate ? m.exchangeRate.toFixed(2) : null,
        commission: m.commission.toFixed(2),
        performedBy: m.performedBy,
        reference: m.reference,
        note: m.note,
        createdAt: m.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("GET /api/bank-accounts/[id]/movements failed", error);
    return Response.json({ error: "No se pudieron cargar los movimientos." }, { status: 500 });
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }
  const denied = await guardSession(request);
  if (denied) return denied;

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "El cuerpo de la solicitud debe ser JSON válido." }, { status: 400 });
  }

  const parsed = bankMovementCreateSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Los datos del movimiento no son válidos." },
      { status: 400 },
    );
  }

  let bcvRate: string | null = null;
  try {
    bcvRate = (await fetchBcvRate()).rate;
  } catch {
    bcvRate = null;
  }

  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const { type, amount, commission, reference, note } = parsed.data;
    const amountDec = new Prisma.Decimal(amount.toFixed(2));
    const commissionDec = new Prisma.Decimal(commission.toFixed(2));

    const result = await prisma.$transaction(
      async (tx) => {
        const account = await tx.bankAccount.findUnique({ where: { id } });
        if (!account) throw new Error("NOT_FOUND");
        if (!account.active) throw new Error("INACTIVE");

        const debitTotal = amountDec.plus(commissionDec);
        if (type === "OUT" && account.balance.lt(debitTotal)) {
          throw new Error("INSUFFICIENT_FUNDS");
        }

        const nextBalance =
          type === "IN"
            ? account.balance.plus(amountDec).minus(commissionDec)
            : account.balance.minus(debitTotal);

        if (nextBalance.lt(0)) {
          throw new Error("INSUFFICIENT_FUNDS");
        }

        return tx.bankAccount.update({
          where: { id },
          data: {
            balance: nextBalance,
            movements: {
              create: {
                companyId: account.companyId,
                type,
                amount: amountDec,
                commission: commissionDec,
                exchangeRate: bcvRate ? new Prisma.Decimal(bcvRate) : null,
                performedBy: "Usuario",
                reference: reference || null,
                note: note || (type === "IN" ? "Ingreso de saldo" : "Retiro de saldo"),
              },
            },
          },
          select: { id: true, balance: true },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return Response.json({
      account: { id: result.id, balance: result.balance.toFixed(2) },
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "NOT_FOUND") {
        return Response.json({ error: "La cuenta bancaria no existe." }, { status: 404 });
      }
      if (error.message === "INACTIVE") {
        return Response.json({ error: "La cuenta bancaria está inactiva." }, { status: 409 });
      }
      if (error.message === "INSUFFICIENT_FUNDS") {
        return Response.json({ error: "Saldo insuficiente para registrar este movimiento." }, { status: 400 });
      }
    }
    console.error("POST /api/bank-accounts/[id]/movements failed", error);
    return Response.json({ error: "No se pudo registrar el movimiento." }, { status: 500 });
  }
}
