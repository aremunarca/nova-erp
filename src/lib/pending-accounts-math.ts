import { Prisma } from "@/generated/prisma/client";

export type PendingAccountPaymentLine = {
  method: "CASH" | "CARD" | "TRANSFER";
  currency: "VES" | "USD";
  amount: number;
};

export type AppliedPaymentLine = {
  method: "CASH" | "CARD" | "TRANSFER";
  currency: "VES" | "USD";
  amount: string;
  amountUsd: string;
  amountBs: string;
};

export function calculatePendingAccountPayment(
  payments: PendingAccountPaymentLine[],
  currentPaidUsd: string,
  currentPaidBs: string,
  currentBalanceUsd: string,
  currentBalanceBs: string,
  rate: string,
) {
  const exchangeRate = new Prisma.Decimal(rate);
  const balanceUsdDec = new Prisma.Decimal(currentBalanceUsd);
  const balanceBsDec = new Prisma.Decimal(currentBalanceBs);

  let abonoBsDec = new Prisma.Decimal(0);
  let abonoUsdDec = new Prisma.Decimal(0);

  const lines: AppliedPaymentLine[] = payments.map((payment) => {
    const amountDec = new Prisma.Decimal(payment.amount.toFixed(2));
    const amountBsDec =
      payment.currency === "USD"
        ? amountDec.mul(exchangeRate).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
        : amountDec;
    const amountUsdDec =
      payment.currency === "USD"
        ? amountDec
        : amountDec.div(exchangeRate).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    abonoBsDec = abonoBsDec.plus(amountBsDec);
    abonoUsdDec = abonoUsdDec.plus(amountUsdDec);

    return {
      method: payment.method,
      currency: payment.currency,
      amount: amountDec.toFixed(2),
      amountUsd: amountUsdDec.toFixed(2),
      amountBs: amountBsDec.toFixed(2),
    };
  });

  if (abonoBsDec.gt(balanceBsDec) && abonoUsdDec.gt(balanceUsdDec)) {
    throw new Error("El abono supera el saldo pendiente de la cuenta.");
  }

  const paidBsClamped = abonoBsDec.gt(balanceBsDec) ? balanceBsDec : abonoBsDec;
  const paidUsdClamped = abonoUsdDec.gt(balanceUsdDec) ? balanceUsdDec : abonoUsdDec;

  const nextPaidBs = new Prisma.Decimal(currentPaidBs).plus(paidBsClamped).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  const nextPaidUsd = new Prisma.Decimal(currentPaidUsd).plus(paidUsdClamped).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  const nextBalanceBs = balanceBsDec.minus(paidBsClamped).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  const nextBalanceUsd = balanceUsdDec.minus(paidUsdClamped).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  const status: "PAID" | "PARTIAL" = nextBalanceBs.lte(0) || nextBalanceUsd.lte(0) ? "PAID" : "PARTIAL";

  return {
    lines,
    abonoUsd: paidUsdClamped.toFixed(2),
    abonoBs: paidBsClamped.toFixed(2),
    nextPaidUsd: nextPaidUsd.toFixed(2),
    nextPaidBs: nextPaidBs.toFixed(2),
    nextBalanceUsd: status === "PAID" ? "0.00" : nextBalanceUsd.toFixed(2),
    nextBalanceBs: status === "PAID" ? "0.00" : nextBalanceBs.toFixed(2),
    status,
  };
}
