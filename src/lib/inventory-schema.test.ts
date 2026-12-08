import { describe, expect, it } from "vitest";
import {
  inventoryProductCreateSchema,
  stockMovementSchema,
} from "./inventory-schema";

const product = {
  name: "Arroz",
  sku: "AR-01",
  category: "Abarrotes",
  location: "Principal",
  type: "GOODS",
  unit: "Kg",
  costUsd: "1.25",
  priceUsd: "2.50",
  stock: "10",
  recipeComponents: [],
};

describe("inventory request validation", () => {
  it("accepts a recipe with unique, positive ingredient quantities", () => {
    const result = inventoryProductCreateSchema.safeParse({
      ...product,
      name: "Combo",
      type: "RECIPE",
      recipeComponents: [{ productId: "rice-id", quantity: "0.5" }],
    });

    expect(result.success).toBe(true);
  });

  it("rejects duplicate recipe ingredients and prices beyond database precision", () => {
    expect(
      inventoryProductCreateSchema.safeParse({
        ...product,
        type: "RECIPE",
        recipeComponents: [
          { productId: "rice-id", quantity: "1" },
          { productId: "rice-id", quantity: "2" },
        ],
      }).success,
    ).toBe(false);
    expect(
      inventoryProductCreateSchema.safeParse({ ...product, priceUsd: "100000000" }).success,
    ).toBe(false);
  });

  it("requires a transfer destination and positive movement quantity", () => {
    expect(
      stockMovementSchema.safeParse({ type: "TRANSFER", productId: "p1", toLocation: "" }).success,
    ).toBe(false);
    expect(
      stockMovementSchema.safeParse({ type: "OUT", productId: "p1", quantity: "0" }).success,
    ).toBe(false);
  });
});
