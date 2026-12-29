import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  buildAnnualReportBuffer,
  countUndatedAccounts,
  getAvailableYears,
  MONTH_NAMES,
  UNDATED_SHEET_NAME,
  type ReportAccount,
} from "./pending-accounts-excel";

const datedAccounts: ReportAccount[] = [
  {
    id: "acc_1",
    number: 578,
    type: "RECEIVABLE",
    subjectLabel: "Cliente: EL PODER DE LA ESPERANZA, C.A",
    status: "PAID",
    overdue: false,
    totalUsd: "169.00",
    paidUsd: "169.00",
    balanceUsd: "0.00",
    documentNumber: "1-000006",
    issueDate: "2026-01-01",
    dueDate: "2026-01-01",
    note: "Importado desde Excel (CxC)",
    observations: "Mes: Enero | Doc: 1-000006 | Vendedor Tel: 0424-4042682",
    createdAt: "2026-12-11T19:03:12.000Z",
    customer: { id: "c1", name: "EL PODER DE LA ESPERANZA, C.A" },
    seller: { id: "s1", code: "00012", name: "Javier Carrizo" },
    sale: null,
  },
  {
    id: "acc_2",
    number: 590,
    type: "RECEIVABLE",
    subjectLabel: "Cliente: ALVARO LUIS GONZALEZ CANELON",
    status: "PAID",
    overdue: false,
    totalUsd: "575.32",
    paidUsd: "575.32",
    balanceUsd: "0.00",
    documentNumber: "1-000255",
    issueDate: "2026-02-04",
    dueDate: "2026-02-04",
    note: "Importado desde Excel (CxC)",
    observations: "Mes: Febrero | Doc: 1-000255 | Vendedor Tel: 0424-4042682",
    createdAt: "2026-12-11T19:03:12.000Z",
    customer: { id: "c2", name: "ALVARO LUIS GONZALEZ CANELON" },
    seller: { id: "s2", code: "00049", name: "Gerson Medina" },
    sale: null,
  },
  {
    id: "acc_3",
    number: 638,
    type: "RECEIVABLE",
    subjectLabel: "Cliente: BRAYANNY NATHALIA ROMAN SOSA",
    status: "PARTIAL",
    overdue: false,
    totalUsd: "525.80",
    paidUsd: "0.36",
    balanceUsd: "525.44",
    documentNumber: "1-003468",
    issueDate: "2026-12-08",
    dueDate: "2026-12-08",
    note: "Importado desde Excel (CxC)",
    observations: "Mes: Diciembre | Doc: 1-003468 | Vendedor Tel: 0424-4042682",
    createdAt: "2026-12-11T19:03:12.000Z",
    customer: { id: "c3", name: "BRAYANNY NATHALIA ROMAN SOSA" },
    seller: { id: "s2", code: "00049", name: "Gerson Medina" },
    sale: null,
  },
];

describe("pending-accounts-excel", () => {
  it("groups notes by issueDate without UTC timezone shift and renders documentNumber", async () => {
    expect(getAvailableYears(datedAccounts)).toEqual([2026]);
    expect(countUndatedAccounts(datedAccounts)).toBe(0);

    const buffer = await buildAnnualReportBuffer(datedAccounts, { year: 2026 });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);

    expect(wb.worksheets.map((w) => w.name)).toEqual(["Resumen Anual", ...MONTH_NAMES]);

    const summary = wb.getWorksheet("Resumen Anual")!;
    expect(summary.getCell("A1").value).toBe("RESUMEN ANUAL DE COBROS Y PENDIENTES POR MES");
    expect(summary.getCell("B4").value).toEqual({ formula: "COUNTA(Enero!A5:A54)" });
    expect(summary.getCell("C4").value).toEqual({ formula: "Enero!F55" });
    expect(summary.getCell("D4").value).toEqual({ formula: "Enero!G55" });
    expect(summary.getCell("E4").value).toEqual({ formula: "Enero!H55" });
    expect(summary.getCell("A16").value).toBe("TOTAL ANUAL");
    expect(summary.getCell("D16").value).toEqual({ formula: "SUM(D4:D15)" });

    const enero = wb.getWorksheet("Enero")!;
    expect(enero.views[0]).toMatchObject({ state: "frozen", ySplit: 4 });
    expect(enero.getCell("A1").value).toBe("CONTROL DE NOTAS Y COBROS - ENERO");
    expect(enero.getCell("A5").value).toBe("1-000006");
    expect(enero.getCell("B5").value).toEqual(new Date(Date.UTC(2026, 0, 1)));
    expect(enero.getCell("C5").value).toBe("EL PODER DE LA ESPERANZA, C.A");
    expect(enero.getCell("D5").value).toBe("00012 - Javier Carrizo");
    expect(enero.getCell("E5").value).toBe("Pagado");
    expect(enero.getCell("F5").value).toBe(169);
    expect(enero.getCell("G5").value).toBe(169);
    expect(enero.getCell("H5").value).toEqual({ formula: "F5-G5" });

    const febrero = wb.getWorksheet("Febrero")!;
    expect(febrero.getCell("A5").value).toBe("1-000255");
    expect(febrero.getCell("B5").value).toEqual(new Date(Date.UTC(2026, 1, 4)));

    const diciembre = wb.getWorksheet("Diciembre")!;
    expect(diciembre.getCell("A5").value).toBe("1-003468");
    expect(diciembre.getCell("A6").value).toBeNull();
  });

  it("places undated accounts in a dedicated Sin Fecha sheet without polluting Diciembre", async () => {
    const undatedAccount: ReportAccount = {
      id: "acc_undated",
      number: 6,
      type: "RECEIVABLE",
      subjectLabel: "Cliente: ALEJANDRA ISABELA GIL LEON",
      status: "PENDING",
      overdue: false,
      totalUsd: "4495.29",
      paidUsd: "0.00",
      balanceUsd: "4495.29",
      documentNumber: null,
      issueDate: null,
      dueDate: null,
      note: "Importado desde Excel (CxC)",
      observations: "Vendedor: 00001 - Lizenny Leon",
      createdAt: "2026-12-11T19:03:12.000Z",
      customer: { id: "c4", name: "ALEJANDRA ISABELA GIL LEON" },
      seller: { id: "s3", code: "00001", name: "Lizenny Leon" },
      sale: null,
    };

    const all = [...datedAccounts, undatedAccount];
    expect(countUndatedAccounts(all)).toBe(1);

    const buffer = await buildAnnualReportBuffer(all, { year: 2026 });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);

    expect(wb.worksheets.map((w) => w.name)).toEqual([
      "Resumen Anual",
      ...MONTH_NAMES,
      UNDATED_SHEET_NAME,
    ]);

    const summary = wb.getWorksheet("Resumen Anual")!;
    expect(summary.getCell("A16").value).toBe(UNDATED_SHEET_NAME);
    expect(summary.getCell("B16").value).toEqual({ formula: "COUNTA('Sin Fecha'!A5:A54)" });
    expect(summary.getCell("C16").value).toEqual({ formula: "'Sin Fecha'!F55" });
    expect(summary.getCell("A17").value).toBe("TOTAL ANUAL");
    expect(summary.getCell("B17").value).toEqual({ formula: "SUM(B4:B16)" });

    const diciembre = wb.getWorksheet("Diciembre")!;
    expect(diciembre.getCell("A5").value).toBe("1-003468");
    expect(diciembre.getCell("A6").value).toBeNull();

    const sinFecha = wb.getWorksheet(UNDATED_SHEET_NAME)!;
    expect(sinFecha.getCell("A1").value).toBe("CONTROL DE NOTAS Y COBROS - SIN FECHA");
    expect(sinFecha.getCell("A5").value).toBe("#6");
    expect(sinFecha.getCell("B5").value).toBe("");
    expect(sinFecha.getCell("C5").value).toBe("ALEJANDRA ISABELA GIL LEON");
    expect(sinFecha.getCell("D5").value).toBe("00001 - Lizenny Leon");
    expect(sinFecha.getCell("F5").value).toBe(4495.29);
  });
});
