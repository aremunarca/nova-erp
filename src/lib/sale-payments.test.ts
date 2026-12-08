import { describe, expect, it } from "vitest";
import { calculatePaymentTotalBs } from "./sale-payments";

describe("calculatePaymentTotalBs", () => {
  it("converts USD cash and adds Bs card or transfer payments", () => {
    const total = calculatePaymentTotalBs(
      [
        { method: "CASH", currency: "USD", amount: 10 },
        { method: "CARD", currency: "VES", amount: 250 },
        { method: "TRANSFER", currency: "VES", amount: 50 },
      ],
      "20.00000000",
    );

    expect(total).toBe("500.00");
  });

  it("rounds each USD payment to Bs cents before summing", () => {
    const total = calculatePaymentTotalBs(
      [
        { method: "CASH", currency: "USD", amount: 0.01 },
        { method: "CASH", currency: "USD", amount: 0.01 },
      ],
      "1.23500000",
    );

    expect(total).toBe("0.02");
  });
});
