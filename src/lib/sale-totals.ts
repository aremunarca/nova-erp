import { Prisma } from "@/generated/prisma/client";

export type SaleTotalInput = {
  quantity: number;
  unitPriceUsd: string;
};

export function calculateSaleTotals(items: SaleTotalInput[], rate: string) {
  const exchangeRate = new Prisma.Decimal(rate);
  let totalUsd = new Prisma.Decimal(0);
  let totalBs = new Prisma.Decimal(0);

  const lines = items.map(({ quantity, unitPriceUsd }) => {
    const quantityDecimal = new Prisma.Decimal(quantity.toString());
    const unitPrice = new Prisma.Decimal(unitPriceUsd);
    const subtotalUsd = unitPrice
      .mul(quantityDecimal)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const subtotalBs = subtotalUsd
      .mul(exchangeRate)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    totalUsd = totalUsd.plus(subtotalUsd);
    totalBs = totalBs.plus(subtotalBs);

    return {
      quantity: quantityDecimal.toFixed(3),
      unitPriceUsd: unitPrice.toFixed(6),
      subtotalUsd: subtotalUsd.toFixed(2),
      subtotalBs: subtotalBs.toFixed(2),
    };
  });

  return {
    lines,
    totalUsd: totalUsd.toFixed(2),
    totalBs: totalBs.toFixed(2),
  };
}
