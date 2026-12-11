import { describe, expect, it } from "vitest";
import { createCustomerTemplateCsv, parseCustomerCsv } from "./customer-csv";

describe("parseCustomerCsv", () => {
  it("supports Spanish headers, semicolon delimiters, and quoted commas", () => {
    const rows = parseCustomerCsv(
      'Nombre;Cédula;Teléfono;Correo;Dirección\r\n"Comercial, Norte";V-123;0412;ventas@example.com;"Calle 1"',
    );

    expect(rows).toEqual([
      {
        name: "Comercial, Norte",
        documentId: "V-123",
        phone: "0412",
        email: "ventas@example.com",
        address: "Calle 1",
      },
    ]);
  });

  it("rejects CSV without the required name column", () => {
    expect(() => parseCustomerCsv("Correo,Teléfono\nventas@example.com,0412")).toThrow(
      "El CSV debe incluir una columna Nombre.",
    );
  });

  it("rejects rows with a different number of columns", () => {
    expect(() => parseCustomerCsv("Nombre,Correo\nCliente,cliente@example.com,extra")).toThrow(
      "La fila 2 tiene una cantidad de columnas incorrecta.",
    );
  });

  it("rejects an unclosed quoted field", () => {
    expect(() => parseCustomerCsv('Nombre\n"Cliente')).toThrow(
      "El archivo CSV contiene una comilla sin cerrar.",
    );
  });

  it("generates a valid customer template CSV with example rows", () => {
    const rows = parseCustomerCsv(createCustomerTemplateCsv());
    expect(rows.length).toBeGreaterThanOrEqual(2);
    expect(rows[0].name).toContain("María");
  });
});
