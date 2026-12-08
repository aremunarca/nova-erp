import { describe, expect, it } from "vitest";
import { calculateStatistics } from "@/lib/statistics-summary";

describe("calculateStatistics", () => {
  it("summarizes revenue, margin, payments, products, and the previous date range", () => {
    const summary = calculateStatistics({
      from: new Date("2026-01-01T00:00:00.000Z"),
      toExclusive: new Date("2026-01-09T00:00:00.000Z"),
      comparisonFrom: new Date("2025-12-24T00:00:00.000Z"),
      sales: [
        {
          id: "current",
          number: 2,
          createdAt: new Date("2026-01-02T12:00:00.000Z"),
          exchangeRate: "46",
          totalUsd: "100",
          items: [
            {
              productId: "tea",
              productName: "Té",
              sku: "T-1",
              quantity: "2",
              subtotalUsd: "100",
              category: "Bebidas",
              productType: "GOODS",
            },
          ],
          payments: [
            { method: "CASH", currency: "USD", amount: "50" },
            { method: "TRANSFER", currency: "VES", amount: "920" },
          ],
        },
        {
          id: "previous",
          number: 1,
          createdAt: new Date("2025-12-28T12:00:00.000Z"),
          exchangeRate: "46",
          totalUsd: "50",
          items: [],
          payments: [{ method: "CASH", currency: "USD", amount: "50" }],
        },
      ],
      productCosts: [
        {
          saleId: "current",
          productId: "tea",
          createdAt: new Date("2026-01-02T12:00:00.000Z"),
          quantity: "2",
          unitCostUsd: "20",
        },
        {
          saleId: "previous",
          productId: "tea",
          createdAt: new Date("2025-12-28T12:00:00.000Z"),
          quantity: "1",
          unitCostUsd: "20",
        },
      ],
      commissions: [
        {
          createdAt: new Date("2026-01-03T12:00:00.000Z"),
          currency: "USD",
          commission: "4",
          exchangeRate: null,
        },
      ],
      products: [
        {
          id: "tea",
          name: "Té",
          sku: "T-1",
          category: "Bebidas",
          type: "GOODS",
          stock: "3",
          costUsd: "20",
        },
      ],
      payables: [],
    });

    expect(summary.summary).toEqual({
      orders: 1,
      revenueUsd: "100.00",
      averageTicketUsd: "100.00",
      averageProfitMarginPct: "60.00",
      productCostsUsd: "40.00",
      grossProfitUsd: "60.00",
      financialExpensesUsd: "4.00",
      netProfitUsd: "56.00",
      paidUsd: "70.00",
      pendingUsd: "30.00",
      changes: {
        ordersPct: "0.00",
        revenuePct: "100.00",
        averageTicketPct: "100.00",
        marginPoints: "0.00",
      },
    });
    expect(summary.paymentMethods).toEqual([
      { method: "CASH", label: "Efectivo", amountUsd: "50.00", payments: 1 },
      { method: "TRANSFER", label: "Transferencia", amountUsd: "20.00", payments: 1 },
    ]);
    expect(summary.categories).toEqual([
      { name: "Bebidas", unitsSold: "2.000", revenueUsd: "100.00" },
    ]);
    expect(summary.bestProducts[0]).toMatchObject({
      id: "tea",
      unitsSold: "2.000",
      daysRemaining: "12.0",
      profitUsd: "60.00",
    });
  });

  it("reports new activity and missing cost or exchange-rate data without fabricating totals", () => {
    const summary = calculateStatistics({
      from: new Date("2026-01-01T00:00:00.000Z"),
      toExclusive: new Date("2026-01-02T00:00:00.000Z"),
      comparisonFrom: new Date("2025-12-31T00:00:00.000Z"),
      sales: [
        {
          id: "sale",
          number: 1,
          createdAt: new Date("2026-01-01T12:00:00.000Z"),
          exchangeRate: "46",
          totalUsd: "10",
          items: [],
          payments: [],
        },
      ],
      productCosts: [
        {
          saleId: "sale",
          productId: "missing-cost",
          createdAt: new Date("2026-01-01T12:00:00.000Z"),
          quantity: "1",
          unitCostUsd: null,
        },
      ],
      commissions: [
        {
          createdAt: new Date("2026-01-01T12:00:00.000Z"),
          currency: "VES",
          commission: "46",
          exchangeRate: null,
        },
      ],
      products: [],
      payables: [],
    });

    expect(summary.summary.changes.revenuePct).toBeNull();
    expect(summary.summary.productCostsUsd).toBe("0.00");
    expect(summary.summary.financialExpensesUsd).toBe("0.00");
    expect(summary.unconvertedCommissions).toBe(1);
    expect(summary.uncostedMovements).toBe(1);
  });
});
