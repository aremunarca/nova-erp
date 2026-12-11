import { Prisma } from "@/generated/prisma/client";
import { databaseNotConfigured } from "@/lib/api-error";
import { guardSession } from "@/lib/http";
import { bankTransferSchema } from "@/lib/bank-accounts-schema";
import { fetchBcvRate } from "@/lib/bcv-rate";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";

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

  const parsed = bankTransferSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Los datos de la transferencia no son válidos." },
      { status: 400 },
    );
  }

  const { fromAccountId, toAccountId, amount, exchangeRate, note } = parsed.data;

  let bcvRate: string | null = null;
  if (exchangeRate) {
    bcvRate = exchangeRate.toString();
  } else {
    try {
      bcvRate = (await fetchBcvRate()).rate;
    } catch {
      bcvRate = null;
    }
  }

  try {
    const { prisma } = await getRequestTenantPrisma(request);
    await prisma.$transaction(
      async (tx) => {
        const [from, to] = await Promise.all([
          tx.bankAccount.findUnique({ where: { id: fromAccountId } }),
          tx.bankAccount.findUnique({ where: { id: toAccountId } }),
        ]);

        if (!from || !to) throw new Error("NOT_FOUND");
        if (!from.active || !to.active) throw new Error("INACTIVE");

        const outAmount = new Prisma.Decimal(amount.toFixed(2));
        if (from.balance.lt(outAmount)) {
          throw new Error("INSUFFICIENT_FUNDS");
        }

        let inAmount = outAmount;
        let usedRate: Prisma.Decimal | null = null;

        if (from.currency !== to.currency) {
          if (!bcvRate) {
            throw new Error("MISSING_RATE");
          }
          usedRate = new Prisma.Decimal(bcvRate);
          inAmount =
            from.currency === "USD"
              ? outAmount.mul(usedRate).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
              : outAmount.div(usedRate).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
        }

        await tx.bankAccount.update({
          where: { id: from.id },
          data: {
            balance: from.balance.minus(outAmount),
            movements: {
              create: {
                companyId: from.companyId,
                type: "TRANSFER_OUT",
                amount: outAmount,
                exchangeRate: usedRate,
                performedBy: "Usuario",
                note: note || `Transferencia hacia ${to.name}`,
              },
            },
          },
        });

        await tx.bankAccount.update({
          where: { id: to.id },
          data: {
            balance: to.balance.plus(inAmount),
            movements: {
              create: {
                companyId: to.companyId,
                type: "TRANSFER_IN",
                amount: inAmount,
                exchangeRate: usedRate,
                performedBy: "Usuario",
                note: note || `Transferencia desde ${from.name}`,
              },
            },
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "NOT_FOUND") {
        return Response.json({ error: "Alguna de las cuentas no existe." }, { status: 404 });
      }
      if (error.message === "INACTIVE") {
        return Response.json({ error: "Las cuentas deben estar activas para transferir." }, { status: 409 });
      }
      if (error.message === "INSUFFICIENT_FUNDS") {
        return Response.json({ error: "Saldo insuficiente en la cuenta de origen." }, { status: 400 });
      }
      if (error.message === "MISSING_RATE") {
        return Response.json({ error: "Indica la tasa de cambio para transferir entre monedas distintas." }, { status: 400 });
      }
    }
    console.error("POST /api/bank-accounts/transfer failed", error);
    return Response.json({ error: "No se pudo completar la transferencia." }, { status: 500 });
  }
}
