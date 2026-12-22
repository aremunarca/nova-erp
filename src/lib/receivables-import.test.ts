import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  normalizeDocumentId,
  normalizePhone,
  parseCustomerCell,
  parseExcelDate,
  parseFlexibleMoney,
  parseMoney,
  parseReceivablesAuto,
  parseReceivablesFormat2Tsv,
  parseReceivablesFormat3Tsv,
  parseReceivablesTsv,
  parseSellerCell,
} from "@/lib/receivables-import";

describe("receivables-import", () => {
  it("normalizes customer code and redundant parenthetical names", () => {
    expect(parseCustomerCell("00083 - LAMPI MOTORS C.A")).toEqual({
      code: "00083",
      name: "LAMPI MOTORS C.A",
      key: "code:00083",
    });

    expect(
      parseCustomerCell(
        "00021 - MULTISERVICIOS JEONG 2024, C.A (MULTISERVICIOS JEONG 2024, C.A)",
      ),
    ).toEqual({
      code: "00021",
      name: "MULTISERVICIOS JEONG 2024, C.A",
      key: "code:00021",
    });

    expect(
      parseCustomerCell("00623 - FERRO CERAMICA VALCRO, C.A (PRINCIPAL SOCORRO)"),
    ).toEqual({
      code: "00623",
      name: "FERRO CERAMICA VALCRO, C.A (PRINCIPAL SOCORRO)",
      key: "code:00623",
    });
  });

  it("extracts seller code, name, and phones", () => {
    expect(parseSellerCell("00012 - Javier Carrizo 0416-1687943")).toEqual({
      code: "00012",
      name: "Javier Carrizo",
      phone: "0416-1687943",
      key: "code:00012",
    });

    expect(parseSellerCell("00008 - OFICINA")).toEqual({
      code: "00008",
      name: "OFICINA",
      phone: null,
      key: "code:00008",
    });

    expect(
      parseSellerCell("00049 - GERSON MEDINA 0412-9782229 / 0424-4690669"),
    ).toEqual({
      code: "00049",
      name: "GERSON MEDINA",
      phone: "0412-9782229 / 0424-4690669",
      key: "code:00049",
    });
  });

  it("parses money and Excel M/D/YYYY dates", () => {
    expect(parseMoney("4,659.05")).toBe(4659.05);
    expect(parseMoney("0")).toBe(0);
    expect(parseExcelDate("5/12/2026")).toBe("2026-05-12");
    expect(parseExcelDate("")).toBeNull();
  });

  it("parses and deduplicates all rows from cuentas-por-cobrar.tsv", () => {
    const tsvPath = path.resolve(process.cwd(), "scripts/data/cuentas-por-cobrar.tsv");
    const content = fs.readFileSync(tsvPath, "utf8");
    const result = parseReceivablesTsv(content);

    expect(result.stats.totalRows).toBe(577);
    expect(result.stats.uniqueCustomers).toBeLessThan(577);
    expect(result.stats.duplicateCustomerRowsFiltered).toBeGreaterThan(0);
    expect(result.stats.uniqueSellers).toBeGreaterThan(0);
    expect(result.stats.balanceUsd).toBeGreaterThan(0);
  });

  it("parses flexible money formats and deduplicates format 2 TSV", () => {
    expect(parseFlexibleMoney("$169,00")).toBe(169);
    expect(parseFlexibleMoney("575.32")).toBe(575.32);
    expect(parseFlexibleMoney("1,912,63")).toBe(1912.63);
    expect(parseFlexibleMoney("$1.912,30")).toBe(1912.3);
    expect(parseFlexibleMoney("1,658.95")).toBe(1658.95);
    expect(parseFlexibleMoney("$525,44")).toBe(525.44);

    const tsvPath = path.resolve(process.cwd(), "scripts/data/cuentas-formato-2.tsv");
    const content = fs.readFileSync(tsvPath, "utf8");
    const result = parseReceivablesFormat2Tsv(content);

    expect(result.stats.totalRows).toBe(62);
    expect(result.stats.uniqueCustomers).toBe(5);
    expect(result.stats.duplicateCustomerRowsFiltered).toBe(57);
    expect(result.stats.uniqueSellers).toBe(1);
    expect(result.stats.skippedCancelled).toBe(1);
    expect(result.stats.balanceUsd).toBe(525.44);
  });

  it("normalizes documentId and phone, and parses format 3 TSV with Motoflash data", () => {
    expect(normalizeDocumentId("j506306395")).toBe("J506306395");
    expect(normalizeDocumentId("no sale ")).toBeNull();
    expect(normalizeDocumentId("ND")).toBeNull();
    expect(normalizePhone(" 04121904742")).toBe("04121904742");
    expect(normalizePhone("n/d")).toBeNull();
    expect(normalizePhone("")).toBeNull();

    expect(parseSellerCell("6 - Julio Candiales    0412-5731804")).toEqual({
      code: "00006",
      name: "Julio Candiales",
      phone: "0412-5731804",
      key: "code:00006",
    });

    const tsvPath = path.resolve(process.cwd(), "scripts/data/cuentas-motoflash.tsv");
    const content = fs.readFileSync(tsvPath, "utf8");
    const result = parseReceivablesAuto(content);

    expect(result.format).toBe(3);
    expect(result.stats.totalRows).toBe(113);
    expect(result.stats.uniqueCustomers).toBeGreaterThan(0);

    const vh11 = result.customers.find((c) => c.code === "00017");
    expect(vh11?.documentId).toBe("J506945924");
    expect(vh11?.phone).toBe("04244125490");

    const karlenis = result.customers.find((c) => c.code === "00111");
    expect(karlenis?.documentId).toBeNull();
    expect(karlenis?.phone).toBeNull();
  });
});
