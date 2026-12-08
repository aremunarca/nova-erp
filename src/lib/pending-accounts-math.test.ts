import { describe, expect, it } from "vitest";
import { calculatePendingAccountPayment } from "./pending-accounts-math";

describe("calculatePendingAccountPayment", () => {
  it("applies partial USD payment and marks account as PARTIAL", () => {
    const res = calculatePendingAccountPayment(
      [{ method: "CASH", currency: "USD", amount: 25 }],
      "0.00",
      "0.00",
      "100.00",
      "5000.00",
      "50.00",
    );

    expect(res.status).toBe("PARTIAL");
    expect(res.nextPaidUsd).toBe("25.00");
    expect(res.nextPaidBs).toBe("1250.00");
    expect(res.nextBalanceUsd).toBe("75.00");
    expect(res.nextBalanceBs).toBe("3750.00");
  });

  it("marks account as PAID when full balance is covered", () => {
    const res = calculatePendingAccountPayment(
      [{ method: "TRANSFER", currency: "VES", amount: 3750 }],
      "25.00",
      "1250.00",
      "75.00",
      "3750.00",
      "50.00",
    );

    expect(res.status).toBe("PAID");
    expect(res.nextBalanceUsd).toBe("0.00");
    expect(res.nextBalanceBs).toBe("0.00");
  });

  it("rejects overpayment", () => {
    expect(() =>
      calculatePendingAccountPayment(
        [{ method: "CASH", currency: "USD", amount: 150 }],
        "0.00",
        "0.00",
        "100.00",
        "5000.00",
        "50.00",
      ),
    ).toThrow("supera el saldo");
  });
});
