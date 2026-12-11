import { Prisma } from "@/generated/prisma/client";
import { databaseNotConfigured } from "@/lib/api-error";
import { guardSession } from "@/lib/http";
import { fetchBcvRate } from "@/lib/bcv-rate";
import { calculatePendingAccountPayment } from "@/lib/pending-accounts-math";
import { pendingAccountPaymentSchema } from "@/lib/pending-accounts-schema";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";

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

  const parsed = pendingAccountPaymentSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Los datos del abono no son válidos." },
      { status: 400 },
    );
  }

  let bcvRate;
  try {
    bcvRate = await fetchBcvRate();
  } catch {
    return Response.json({ error: "No se pudo confirmar la tasa oficial del BCV." }, { status: 503 });
  }

  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const updated = await prisma.$transaction(
      async (tx) => {
        const account = await tx.pendingAccount.findUnique({ where: { id } });
        if (!account) {
          throw new Error("NOT_FOUND");
        }
        if (account.status === "PAID") {
          throw new Error("ALREADY_PAID");
        }

        const calc = calculatePendingAccountPayment(
          parsed.data.payments.map((p) => ({
            method: p.method,
            currency: "USD",
            amount: p.amountUsd,
          })),
          account.paidUsd.toFixed(2),
          account.paidBs.toFixed(2),
          account.balanceUsd.toFixed(2),
          account.balanceBs.toFixed(2),
          bcvRate.rate,
        );

        const rateDec = new Prisma.Decimal(bcvRate.rate);
        return tx.pendingAccount.update({
          where: { id },
          data: {
            status: calc.status,
            paidUsd: new Prisma.Decimal(calc.nextPaidUsd),
            paidBs: new Prisma.Decimal(calc.nextPaidBs),
            balanceUsd: new Prisma.Decimal(calc.nextBalanceUsd),
            balanceBs: new Prisma.Decimal(calc.nextBalanceBs),
            payments: {
              create: calc.lines.map((line) => ({
                method: line.method,
                currency: line.currency,
                amount: new Prisma.Decimal(line.amount),
                exchangeRate: rateDec,
                amountUsd: new Prisma.Decimal(line.amountUsd),
                amountBs: new Prisma.Decimal(line.amountBs),
                note: parsed.data.note || null,
              })),
            },
          },
          select: { id: true, number: true, status: true, balanceUsd: true, balanceBs: true },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return Response.json({
      account: {
        id: updated.id,
        number: updated.number,
        status: updated.status,
        balanceUsd: updated.balanceUsd.toFixed(2),
        balanceBs: updated.balanceBs.toFixed(2),
      },
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "NOT_FOUND") {
        return Response.json({ error: "La cuenta pendiente no existe." }, { status: 404 });
      }
      if (error.message === "ALREADY_PAID") {
        return Response.json({ error: "Esta cuenta ya está pagada en su totalidad." }, { status: 409 });
      }
      if (error.message.includes("supera el saldo")) {
        return Response.json({ error: error.message }, { status: 400 });
      }
    }
    console.error("POST /api/pending-accounts/[id]/payments failed", error);
    return Response.json({ error: "No se pudo registrar el abono." }, { status: 500 });
  }
}
