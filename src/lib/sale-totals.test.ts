import { describe, expect, it } from "vitest";
import { calculateSaleTotals } from "./sale-totals";

describe("calculateSaleTotals", () => {
  it("uses decimal-safe rounding for Bs totals", () => {
    const result = calculateSaleTotals(
      [{ quantity: 1, unitPriceUsd: "2.000000" }],
      "685.94000000",
    );

    expect(result).toEqual({
      lines: [
        {
          quantity: "1.000",
          unitPriceUsd: "2.000000",
          subtotalUsd: "2.00",
          subtotalBs: "1371.88",
        },
      ],
      totalUsd: "2.00",
      totalBs: "1371.88",
    });
  });

  it("keeps fractional quantities at three decimal places", () => {
    const result = calculateSaleTotals(
      [{ quantity: 1.25, unitPriceUsd: "0.80" }],
      "100.00000000",
    );

    expect(result.lines[0]).toMatchObject({
      quantity: "1.250",
      subtotalUsd: "1.00",
      subtotalBs: "100.00",
    });
  });
});
