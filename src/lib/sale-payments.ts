import { Prisma } from "@/generated/prisma/client";
import type { SalePaymentInput } from "@/lib/sales-schema";

export function calculatePaymentTotalBs(payments: SalePaymentInput[], rate: string) {
  const exchangeRate = new Prisma.Decimal(rate);
  const total = payments.reduce((sum, payment) => {
    const amount = new Prisma.Decimal(payment.amount.toString());
    const amountBs =
      payment.currency === "USD"
        ? amount.mul(exchangeRate).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
        : amount;

    return sum.plus(amountBs);
  }, new Prisma.Decimal(0));

  return total.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2);
}
