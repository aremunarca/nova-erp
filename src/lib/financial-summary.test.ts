import { describe, expect, it } from "vitest";
import { calculateFinancialSummary } from "@/lib/financial-summary";

describe("calculateFinancialSummary", () => {
  it("calculates monthly profit and current net capital in USD", () => {
    const summary = calculateFinancialSummary({
      year: 2026,
      month: 4,
      exchangeRate: "46",
      sales: [{ createdAt: new Date("2026-04-10T12:00:00.000Z"), totalUsd: "150" }],
      productCosts: [
        {
          createdAt: new Date("2026-04-10T12:00:00.000Z"),
          quantity: "2",
          unitCostUsd: "20",
        },
      ],
      commissions: [
        {
          createdAt: new Date("2026-04-12T12:00:00.000Z"),
          currency: "VES",
          commission: "230",
          exchangeRate: "46",
        },
        {
          createdAt: new Date("2026-04-13T12:00:00.000Z"),
          currency: "USD",
          commission: "2",
          exchangeRate: null,
        },
      ],
      bankAccounts: [
        { currency: "USD", balance: "100" },
        { currency: "VES", balance: "9200" },
      ],
      products: [{ stock: "4", costUsd: "20" }],
      pendingAccounts: [
        { type: "RECEIVABLE", balanceUsd: "20" },
        { type: "PAYABLE", balanceUsd: "30" },
      ],
    });

    expect(summary.month).toEqual({
      label: "Abr",
      revenue: "150.00",
      productCosts: "40.00",
      financialExpenses: "7.00",
      grossProfit: "110.00",
      netProfit: "103.00",
    });
    expect(summary.capital).toEqual({
      bankBalance: "300.00",
      inventoryValue: "80.00",
      receivables: "20.00",
      payables: "30.00",
      total: "370.00",
    });
    expect(summary.unconvertedCommissions).toBe(0);
    expect(summary.unconvertedBankAccounts).toBe(0);
  });

  it("keeps activity in its UTC month and reports amounts that cannot be converted", () => {
    const summary = calculateFinancialSummary({
      year: 2026,
      month: 1,
      exchangeRate: null,
      sales: [{ createdAt: new Date("2025-12-31T23:30:00.000Z"), totalUsd: "25" }],
      productCosts: [
        {
          createdAt: new Date("2026-01-03T00:00:00.000Z"),
          quantity: "1",
          unitCostUsd: null,
        },
      ],
      commissions: [
        {
          createdAt: new Date("2026-01-02T00:00:00.000Z"),
          currency: "VES",
          commission: "460",
          exchangeRate: null,
        },
      ],
      bankAccounts: [{ currency: "VES", balance: "4600" }],
      products: [],
      pendingAccounts: [],
    });

    expect(summary.month.revenue).toBe("0.00");
    expect(summary.month.financialExpenses).toBe("0.00");
    expect(summary.unconvertedCommissions).toBe(1);
    expect(summary.unconvertedBankAccounts).toBe(1);
    expect(summary.uncostedProductMovements).toBe(1);
  });
});
