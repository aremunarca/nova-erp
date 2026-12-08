import { Prisma } from "@/generated/prisma/client";

export function weightedAverageCost(
  currentStock: Prisma.Decimal,
  currentUnitCost: Prisma.Decimal,
  addedStock: Prisma.Decimal,
  addedUnitCost: Prisma.Decimal,
) {
  const nextStock = currentStock.plus(addedStock);
  if (nextStock.lte(0)) {
    return new Prisma.Decimal(0);
  }

  return currentStock
    .mul(currentUnitCost)
    .plus(addedStock.mul(addedUnitCost))
    .div(nextStock);
}

export function recipeUnitCost(
  components: { quantity: Prisma.Decimal; unitCostUsd: Prisma.Decimal }[],
) {
  return components.reduce(
    (cost, component) => cost.plus(component.quantity.mul(component.unitCostUsd)),
    new Prisma.Decimal(0),
  );
}
