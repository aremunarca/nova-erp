import { describe, expect, it } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { recipeUnitCost, weightedAverageCost } from "./inventory-math";

describe("inventory cost calculations", () => {
  it("calculates weighted average cost after a stock receipt", () => {
    const result = weightedAverageCost(
      new Prisma.Decimal("10"),
      new Prisma.Decimal("2"),
      new Prisma.Decimal("5"),
      new Prisma.Decimal("4"),
    );

    expect(result.toFixed(6)).toBe("2.666667");
  });

  it("calculates recipe unit cost from each component quantity and cost", () => {
    const result = recipeUnitCost([
      { quantity: new Prisma.Decimal("0.5"), unitCostUsd: new Prisma.Decimal("2") },
      { quantity: new Prisma.Decimal("3"), unitCostUsd: new Prisma.Decimal("1") },
    ]);

    expect(result.toFixed(2)).toBe("4.00");
  });
});
