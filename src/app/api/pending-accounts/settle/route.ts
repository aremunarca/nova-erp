import { Prisma } from "@/generated/prisma/client";
import { databaseNotConfigured } from "@/lib/api-error";
import { guardSession } from "@/lib/http";
import { fetchBcvRate } from "@/lib/bcv-rate";
import { pendingAccountSettleSchema } from "@/lib/pending-accounts-schema";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";

/**
 * POST /api/pending-accounts/settle
 * Aplica uno o varios métodos de pago (en USD o VES vía método bancario) sobre una o varias cuentas
 * pendientes (por cobrar o por pagar), registrando automáticamente el movimiento en la cuenta bancaria asociada.
 */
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

  const parsed = pendingAccountSettleSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Los datos del cobro/pago no son válidos." },
      { status: 400 },
    );
  }

  let bcvRate;
  try {
    bcvRate = await fetchBcvRate();
  } catch {
    return Response.json({ error: "No se pudo confirmar la tasa oficial del BCV." }, { status: 503 });
  }

  const rateDec = new Prisma.Decimal(bcvRate.rate);
  const { accountIds, payments, note } = parsed.data;

  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const result = await prisma.$transaction(
      async (tx) => {
        const accounts = await tx.pendingAccount.findMany({
          where: { id: { in: accountIds }, status: { in: ["PENDING", "PARTIAL"] } },
          include: { customer: { select: { name: true } } },
          orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
        });

        if (accounts.length === 0) {
          throw new Error("NO_ACCOUNTS");
        }

        const totalBalanceUsd = accounts.reduce(
          (sum, acc) => sum.plus(acc.balanceUsd),
          new Prisma.Decimal(0),
        );

        const methodIds = payments
          .map((p) => p.bankPaymentMethodId)
          .filter((id): id is string => Boolean(id));

        const bankMethods = methodIds.length
          ? await tx.bankPaymentMethod.findMany({
              where: { id: { in: methodIds }, active: true },
              include: { bankAccount: true },
            })
          : [];
        const methodMap = new Map(bankMethods.map((m) => [m.id, m]));

        let totalPaymentUsd = new Prisma.Decimal(0);
        const resolvedLines = payments.map((p) => {
          const pm = p.bankPaymentMethodId ? methodMap.get(p.bankPaymentMethodId) : undefined;
          const amountUsdDec = new Prisma.Decimal(p.amountUsd.toFixed(2));
          totalPaymentUsd = totalPaymentUsd.plus(amountUsdDec);

          const currency = pm ? pm.bankAccount.currency : p.currency;
          const amountNative =
            currency === "VES"
              ? amountUsdDec.mul(rateDec).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
              : amountUsdDec;
          const amountBs = amountUsdDec.mul(rateDec).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

          return {
            bankAccount: pm?.bankAccount ?? null,
            paymentMethodName: pm?.name ?? (currency === "USD" ? "Efectivo Dólares" : "Bolívares"),
            method: p.method,
            currency,
            amountNative,
            amountUsd: amountUsdDec,
            amountBs,
          };
        });

        if (totalPaymentUsd.gt(totalBalanceUsd)) {
          throw new Error("OVERPAYMENT");
        }

        // 1) Distribuir el monto pagado entre las cuentas pendientes seleccionadas (FIFO / vencimiento)
        let remainingUsdToApply = totalPaymentUsd;
        const primaryLine = resolvedLines[0];

        for (const acc of accounts) {
          if (remainingUsdToApply.lte(0)) break;

          const applyUsd = remainingUsdToApply.gt(acc.balanceUsd) ? acc.balanceUsd : remainingUsdToApply;
          const applyBs = applyUsd.mul(rateDec).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
          remainingUsdToApply = remainingUsdToApply.minus(applyUsd);

          const nextPaidUsd = acc.paidUsd.plus(applyUsd).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
          const nextPaidBs = acc.paidBs.plus(applyBs).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
          const nextBalanceUsd = acc.balanceUsd.minus(applyUsd).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
          const nextBalanceBs = nextBalanceUsd.lte(0)
            ? new Prisma.Decimal(0)
            : acc.balanceBs.minus(applyBs).gt(0)
              ? acc.balanceBs.minus(applyBs).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
              : nextBalanceUsd.mul(rateDec).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

          const nextStatus = nextBalanceUsd.lte(0) ? "PAID" : "PARTIAL";

          await tx.pendingAccount.update({
            where: { id: acc.id },
            data: {
              status: nextStatus,
              paidUsd: nextPaidUsd,
              paidBs: nextPaidBs,
              balanceUsd: nextBalanceUsd,
              balanceBs: nextBalanceBs,
              payments: {
                create: {
                  bankAccountId: primaryLine.bankAccount?.id ?? null,
                  paymentMethodName: resolvedLines.map((l) => l.paymentMethodName).join(" + ").slice(0, 80),
                  method: primaryLine.method,
                  currency: primaryLine.currency,
                  amount:
                    primaryLine.currency === "VES"
                      ? applyBs
                      : applyUsd,
                  exchangeRate: rateDec,
                  amountUsd: applyUsd,
                  amountBs: applyBs,
                  note: note || null,
                },
              },
            },
          });
        }

        // 2) Actualizar saldos y registrar movimientos en cuentas bancarias asociadas
        const isReceivable = accounts[0].type === "RECEIVABLE";
        const subjectLabel = accounts[0].customer?.name ?? accounts[0].subjectName ?? "Cuenta pendiente";

        for (const line of resolvedLines) {
          if (!line.bankAccount) continue;
          const currentBank = await tx.bankAccount.findUnique({ where: { id: line.bankAccount.id } });
          if (!currentBank || !currentBank.active) continue;

          if (!isReceivable && currentBank.balance.lt(line.amountNative)) {
            throw new Error(`INSUFFICIENT_BANK:${currentBank.name}`);
          }

          await tx.bankAccount.update({
            where: { id: currentBank.id },
            data: {
              balance: isReceivable
                ? currentBank.balance.plus(line.amountNative)
                : currentBank.balance.minus(line.amountNative),
              movements: {
                create: {
                  companyId: currentBank.companyId,
                  type: isReceivable ? "IN" : "OUT",
                  amount: line.amountNative,
                  exchangeRate: currentBank.currency === "VES" ? rateDec : null,
                  performedBy: "Sistema",
                  note:
                    note ||
                    `${isReceivable ? "Cobro" : "Pago"} cuenta pendiente · ${subjectLabel} (${line.paymentMethodName})`,
                },
              },
            },
          });
        }

        return { settledCount: accounts.length, appliedUsd: totalPaymentUsd.toFixed(2) };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return Response.json(result);
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "NO_ACCOUNTS") {
        return Response.json({ error: "No hay cuentas pendientes disponibles para liquidar." }, { status: 404 });
      }
      if (error.message === "OVERPAYMENT") {
        return Response.json({ error: "El monto ingresado supera el saldo pendiente." }, { status: 400 });
      }
      if (error.message.startsWith("INSUFFICIENT_BANK:")) {
        const bankName = error.message.split(":")[1];
        return Response.json(
          { error: `Saldo insuficiente en "${bankName}" para realizar este pago.` },
          { status: 400 },
        );
      }
    }
    console.error("POST /api/pending-accounts/settle failed", error);
    return Response.json({ error: "No se pudo procesar el cobro/pago." }, { status: 500 });
  }
}
