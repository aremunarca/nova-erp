import { describe, expect, it } from "vitest";
import { createInventoryTemplateCsv, parseInventoryCsv } from "./inventory-csv";
import { inventoryProductCreateSchema } from "./inventory-schema";

describe("parseInventoryCsv", () => {
  it("reads semicolon-separated products with quoted decimal commas", () => {
    expect(
      parseInventoryCsv(
        "Nombre;SKU;Categoría;Ubicación;Tipo;Unidad;Costo unitario USD;Precio USD;Cantidad\r\n" +
          '"Arroz, Mary";AR-01;Abarrotes;Principal;Producto;Kg;1,25;2,50;12',
      ),
    ).toEqual([
      {
        sku: "AR-01",
        name: "Arroz, Mary",
        category: "Abarrotes",
        location: "Principal",
        type: "GOODS",
        unit: "Kg",
        costUsd: "1.25",
        priceUsd: "2.50",
        stock: "12",
        recipeComponents: [],
      },
    ]);
  });

  it("rejects missing required columns and malformed CSV quotes", () => {
    expect(() => parseInventoryCsv("Nombre,Precio USD\nArroz,2")).toThrow("encabezados obligatorios");
    expect(() => parseInventoryCsv('Nombre,Costo unitario USD,Precio USD,Cantidad\n"Arroz,1,2,3')).toThrow(
      "comilla sin cerrar",
    );
  });

  it("generates a valid inventory template CSV with example rows passing schema validation", () => {
    const rows = parseInventoryCsv(createInventoryTemplateCsv());
    expect(rows.length).toBe(3);
    for (const row of rows) {
      expect(inventoryProductCreateSchema.safeParse(row).success).toBe(true);
    }
  });
});
