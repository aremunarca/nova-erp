import { describe, expect, it } from "vitest";
import { saleCreateSchema } from "./sales-schema";

const sale = {
  items: [{ productId: "product-1", quantity: 1 }],
  payments: [
    { method: "CASH", currency: "USD", amount: 10 },
    { method: "CARD", currency: "VES", amount: 100 },
  ],
};

describe("saleCreateSchema payments", () => {
  it("accepts mixed USD cash and Bs card payments", () => {
    expect(saleCreateSchema.safeParse(sale).success).toBe(true);
  });

  it("rejects USD card payments and amounts with more than 2 decimals", () => {
    const invalidCurrency = saleCreateSchema.safeParse({
      ...sale,
      payments: [{ method: "CARD", currency: "USD", amount: 10 }],
    });
    const invalidPrecision = saleCreateSchema.safeParse({
      ...sale,
      payments: [{ method: "CASH", currency: "VES", amount: 10.001 }],
    });

    expect(invalidCurrency.success).toBe(false);
    expect(invalidPrecision.success).toBe(false);
  });
});
