import ExcelJS from "exceljs";

export type ReportAccount = {
  id: string;
  number: number;
  type: "PAYABLE" | "RECEIVABLE";
  subjectLabel: string;
  status: "PENDING" | "PARTIAL" | "PAID";
  overdue: boolean;
  totalUsd: string;
  paidUsd: string;
  balanceUsd: string;
  documentNumber?: string | null;
  issueDate?: string | null;
  dueDate?: string | null;
  note: string | null;
  observations?: string | null;
  createdAt: string;
  customer: { id: string; name: string } | null;
  seller: { id: string; code: string | null; name: string } | null;
  sale: { id: string; number: number; createdAt: string } | null;
};

type DateParts = {
  year: number;
  month: number; // 0-based (0 = Enero .. 11 = Diciembre)
  day: number;
};

export const MONTH_NAMES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
] as const;

export const UNDATED_SHEET_NAME = "Sin Fecha";
const IMPORT_DEFAULT_NOTE = "Importado desde Excel (CxC)";

const FILL_DARK_BLUE: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF1E3A8A" },
};

const FILL_HEADER_BLUE: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF2563EB" },
};

const FILL_SUBHEADER_BLUE: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFEFF6FF" },
};

const FILL_TOTAL_BLUE: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFDBEAFE" },
};

const FILL_WHITE: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFFFFFFF" },
};

const FILL_SLATE_50: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFF8FAFC" },
};

const FILL_ZEBRA_LEFT_ODD: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFB9CDE5" },
};

const FILL_ZEBRA_LEFT_EVEN: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFDCE6F2" },
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFD1D5DB" } },
  left: { style: "thin", color: { argb: "FFD1D5DB" } },
  bottom: { style: "thin", color: { argb: "FFD1D5DB" } },
  right: { style: "thin", color: { argb: "FFD1D5DB" } },
};

const USD_FORMAT = "$#,##0.00";
const INT_FORMAT = "#,##0";
const PCT_FORMAT = "0.0%";
const DATE_FORMAT = "m/d/yyyy";

export function parseDateParts(raw: string | null | undefined): DateParts | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const ymdMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]) - 1;
    const day = Number(ymdMatch[3]);
    if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
      return { year, month, day };
    }
    return null;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return {
    year: parsed.getFullYear(),
    month: parsed.getMonth(),
    day: parsed.getDate(),
  };
}

export function getAccountDateParts(acc: ReportAccount): DateParts | null {
  return (
    parseDateParts(acc.issueDate) ??
    parseDateParts(acc.sale?.createdAt) ??
    parseDateParts(acc.dueDate) ??
    null
  );
}

export function countUndatedAccounts(accounts: ReportAccount[]): number {
  let count = 0;
  for (const acc of accounts) {
    if (getAccountDateParts(acc) === null) {
      count += 1;
    }
  }
  return count;
}

export function getAgentLabel(seller: ReportAccount["seller"]): string {
  if (!seller) return "Sin agente";
  const code = seller.code?.trim();
  return code ? `${code} - ${seller.name.trim()}` : seller.name.trim();
}

export function getAvailableYears(accounts: ReportAccount[]): number[] {
  const years = new Set<number>();
  for (const acc of accounts) {
    const parts = getAccountDateParts(acc);
    if (parts) {
      years.add(parts.year);
    }
  }
  return [...years].sort((a, b) => b - a);
}

function extractDocFromObservations(observations: string | null | undefined): string | null {
  if (!observations) return null;
  const match = observations.match(/Doc:\s*([^|]+)/i);
  if (!match) return null;
  const cleaned = match[1].trim();
  return cleaned || null;
}

export function getNoteLabel(acc: ReportAccount): string {
  const docNum = acc.documentNumber?.trim();
  if (docNum) return docNum;

  const obsDoc = extractDocFromObservations(acc.observations);
  if (obsDoc) return obsDoc;

  const trimmedNote = acc.note?.trim();
  if (trimmedNote && trimmedNote !== IMPORT_DEFAULT_NOTE) {
    return trimmedNote;
  }

  if (acc.sale) return `Venta #${acc.sale.number}`;
  return `#${acc.number}`;
}

function getCustomerLabel(acc: ReportAccount): string {
  if (acc.customer?.name) return acc.customer.name;
  return acc.subjectLabel.replace(/^Cliente:\s*/, "").trim();
}

function getStatusLabel(acc: ReportAccount): string {
  if (acc.status === "PAID") return "Pagado";
  if (acc.status === "PARTIAL") return "Parcial";
  if (acc.overdue) return "Expirado";
  return "Pendiente";
}

function formatSheetRef(sheetName: string): string {
  return /\s/.test(sheetName) ? `'${sheetName}'` : sheetName;
}

function compareDateParts(a: DateParts | null, b: DateParts | null): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  if (a.year !== b.year) return a.year - b.year;
  if (a.month !== b.month) return a.month - b.month;
  return a.day - b.day;
}

function populateDetailSheet(
  workbook: ExcelJS.Workbook,
  sheetName: string,
  items: ReportAccount[],
  totalRow: number,
  lastDataRow: number,
) {
  const sheet = workbook.addWorksheet(sheetName, {
    views: [{ state: "frozen", ySplit: 4 }],
  });
  sheet.columns = [
    { width: 16 },
    { width: 14 },
    { width: 42 },
    { width: 26 },
    { width: 14 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
  ];

  // Row 1: Title
  sheet.mergeCells("A1:H1");
  const titleCell = sheet.getCell("A1");
  titleCell.value = `CONTROL DE NOTAS Y COBROS - ${sheetName.toUpperCase()}`;
  titleCell.fill = FILL_DARK_BLUE;
  titleCell.font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } };
  titleCell.alignment = { horizontal: "center", vertical: "middle" };
  sheet.getRow(1).height = 28;

  // Row 2: Monthly summary bar
  sheet.mergeCells("A2:B2");
  sheet.mergeCells("D2:F2");
  sheet.mergeCells("G2:H2");
  sheet.getRow(2).height = 22;

  sheet.getCell("A2").value = "Total Cobrado del Mes:";
  sheet.getCell("C2").value = { formula: `G${totalRow}` };
  sheet.getCell("C2").numFmt = USD_FORMAT;
  sheet.getCell("D2").value = "Total Pendiente del Mes:";
  sheet.getCell("G2").value = { formula: `H${totalRow}` };
  sheet.getCell("G2").numFmt = USD_FORMAT;

  for (let c = 1; c <= 8; c++) {
    const cell = sheet.getRow(2).getCell(c);
    cell.fill = FILL_SUBHEADER_BLUE;
    cell.font = { bold: true };
    cell.border = THIN_BORDER;
    cell.alignment = {
      horizontal: c === 3 || c === 7 ? "right" : "left",
      vertical: "middle",
    };
  }

  // Row 4: Table headers
  const headers = [
    "Nota",
    "Fecha",
    "Cliente",
    "Agente",
    "Estado",
    "Primer Cobro",
    "Cobrado",
    "Pendiente",
  ];
  const headerRow = sheet.getRow(4);
  headerRow.height = 22;
  headers.forEach((text, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = text;
    cell.fill = FILL_HEADER_BLUE;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.alignment = { horizontal: idx >= 5 ? "right" : "left", vertical: "middle" };
    cell.border = THIN_BORDER;
  });

  // Data rows starting at Row 5
  items.forEach((acc, idx) => {
    const r = 5 + idx;
    const row = sheet.getRow(r);
    const isOdd = r % 2 === 1;
    const leftFill = isOdd ? FILL_ZEBRA_LEFT_ODD : FILL_ZEBRA_LEFT_EVEN;
    const rightFill = isOdd ? FILL_SLATE_50 : FILL_WHITE;

    row.getCell(1).value = getNoteLabel(acc);

    const parts = getAccountDateParts(acc);
    if (parts) {
      row.getCell(2).value = new Date(Date.UTC(parts.year, parts.month, parts.day));
      row.getCell(2).numFmt = DATE_FORMAT;
    } else {
      row.getCell(2).value = "";
    }

    row.getCell(3).value = getCustomerLabel(acc);
    row.getCell(4).value = getAgentLabel(acc.seller);
    row.getCell(5).value = getStatusLabel(acc);

    row.getCell(6).value = Number(acc.totalUsd);
    row.getCell(6).numFmt = USD_FORMAT;

    row.getCell(7).value = Number(acc.paidUsd);
    row.getCell(7).numFmt = USD_FORMAT;

    row.getCell(8).value = { formula: `F${r}-G${r}` };
    row.getCell(8).numFmt = USD_FORMAT;

    for (let c = 1; c <= 8; c++) {
      const cell = row.getCell(c);
      cell.fill = c <= 4 ? leftFill : rightFill;
      cell.border = THIN_BORDER;
      cell.alignment = { horizontal: c >= 6 ? "right" : "left", vertical: "middle" };
    }
  });

  // Total Row (row 55 or 5 + items.length if > 50)
  const totRow = sheet.getRow(totalRow);
  totRow.height = 22;
  totRow.getCell(1).value = sheetName === UNDATED_SHEET_NAME ? "TOTAL SIN FECHA" : "TOTAL MES";
  totRow.getCell(2).value = { formula: `COUNTA(A5:A${lastDataRow})&" Notas"` };
  totRow.getCell(6).value = { formula: `SUM(F5:F${lastDataRow})` };
  totRow.getCell(6).numFmt = USD_FORMAT;
  totRow.getCell(7).value = { formula: `SUM(G5:G${lastDataRow})` };
  totRow.getCell(7).numFmt = USD_FORMAT;
  totRow.getCell(8).value = { formula: `SUM(H5:H${lastDataRow})` };
  totRow.getCell(8).numFmt = USD_FORMAT;

  for (let c = 1; c <= 8; c++) {
    const cell = totRow.getCell(c);
    cell.fill = FILL_TOTAL_BLUE;
    cell.font = { bold: true };
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: c >= 6 ? "right" : "left", vertical: "middle" };
  }
}

/**
 * Builds a single Excel workbook matching the template:
 * - Sheet 1: "Resumen Anual"
 * - Sheets 2..13: "Enero" .. "Diciembre" (with Agente column included)
 * - Sheet 14 (only when undated accounts exist): "Sin Fecha"
 */
export async function buildAnnualReportBuffer(
  accounts: ReportAccount[],
  options?: { year?: number },
): Promise<ArrayBuffer> {
  const targetYear = options?.year;
  const byMonth: ReportAccount[][] = Array.from({ length: 12 }, () => []);
  const undated: ReportAccount[] = [];

  for (const acc of accounts) {
    const parts = getAccountDateParts(acc);
    if (!parts) {
      undated.push(acc);
      continue;
    }
    if (targetYear && parts.year !== targetYear) {
      continue;
    }
    byMonth[parts.month].push(acc);
  }

  for (const list of byMonth) {
    list.sort((a, b) => {
      const cmp = compareDateParts(getAccountDateParts(a), getAccountDateParts(b));
      return cmp !== 0 ? cmp : a.number - b.number;
    });
  }
  undated.sort((a, b) => a.number - b.number);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Administración Nova";
  workbook.created = new Date();

  const summarySheet = workbook.addWorksheet("Resumen Anual");
  summarySheet.columns = [
    { width: 16 },
    { width: 14 },
    { width: 20 },
    { width: 18 },
    { width: 18 },
    { width: 14 },
  ];

  // Resumen Anual - Row 1: Title
  summarySheet.mergeCells("A1:F1");
  const summaryTitle = summarySheet.getCell("A1");
  summaryTitle.value = "RESUMEN ANUAL DE COBROS Y PENDIENTES POR MES";
  summaryTitle.fill = FILL_DARK_BLUE;
  summaryTitle.font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } };
  summaryTitle.alignment = { horizontal: "center", vertical: "middle" };
  summarySheet.getRow(1).height = 28;

  // Resumen Anual - Row 3: Table headers
  const summaryHeaders = [
    "Mes",
    "Total Notas",
    "Total Primer Cobro",
    "Total Cobrado",
    "Total Pendiente",
    "% Cobrado",
  ];
  const summaryHeaderRow = summarySheet.getRow(3);
  summaryHeaderRow.height = 22;
  summaryHeaders.forEach((text, idx) => {
    const cell = summaryHeaderRow.getCell(idx + 1);
    cell.value = text;
    cell.fill = FILL_HEADER_BLUE;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.alignment = { horizontal: idx === 0 ? "left" : "center", vertical: "middle" };
    cell.border = THIN_BORDER;
  });

  // Track each section's totalRow so Resumen Anual formulas match even if >50 rows
  const sectionMeta: Array<{
    sheetName: string;
    items: ReportAccount[];
    totalRow: number;
    lastDataRow: number;
  }> = MONTH_NAMES.map((sheetName, monthIdx) => {
    const items = byMonth[monthIdx];
    const totalRow = Math.max(55, 5 + items.length);
    const lastDataRow = totalRow - 1;
    return { sheetName, items, totalRow, lastDataRow };
  });

  if (undated.length > 0) {
    const totalRow = Math.max(55, 5 + undated.length);
    sectionMeta.push({
      sheetName: UNDATED_SHEET_NAME,
      items: undated,
      totalRow,
      lastDataRow: totalRow - 1,
    });
  }

  // Resumen Anual - Rows 4..15 (+ Row 16 "Sin Fecha" if undated.length > 0)
  sectionMeta.forEach(({ sheetName, totalRow, lastDataRow }, idx) => {
    const r = 4 + idx;
    const row = summarySheet.getRow(r);
    const rowFill = r % 2 === 0 ? FILL_WHITE : FILL_SLATE_50;
    const sheetRef = formatSheetRef(sheetName);

    row.getCell(1).value = sheetName;
    row.getCell(2).value = { formula: `COUNTA(${sheetRef}!A5:A${lastDataRow})` };
    row.getCell(2).numFmt = INT_FORMAT;

    row.getCell(3).value = { formula: `${sheetRef}!F${totalRow}` };
    row.getCell(3).numFmt = USD_FORMAT;

    row.getCell(4).value = { formula: `${sheetRef}!G${totalRow}` };
    row.getCell(4).numFmt = USD_FORMAT;

    row.getCell(5).value = { formula: `${sheetRef}!H${totalRow}` };
    row.getCell(5).numFmt = USD_FORMAT;

    row.getCell(6).value = { formula: `IF((D${r}+E${r})=0, 0, D${r}/(D${r}+E${r}))` };
    row.getCell(6).numFmt = PCT_FORMAT;

    for (let c = 1; c <= 6; c++) {
      const cell = row.getCell(c);
      cell.fill = rowFill;
      cell.border = THIN_BORDER;
      cell.alignment = { horizontal: c === 1 ? "left" : "right", vertical: "middle" };
    }
  });

  // Resumen Anual - TOTAL ANUAL row (row 16 normally, row 17 if "Sin Fecha" is present)
  const lastSummaryDataRow = 3 + sectionMeta.length;
  const totalAnnualRowIndex = lastSummaryDataRow + 1;
  const totalAnnualRow = summarySheet.getRow(totalAnnualRowIndex);
  totalAnnualRow.height = 22;
  totalAnnualRow.getCell(1).value = "TOTAL ANUAL";
  totalAnnualRow.getCell(2).value = { formula: `SUM(B4:B${lastSummaryDataRow})` };
  totalAnnualRow.getCell(2).numFmt = INT_FORMAT;
  totalAnnualRow.getCell(3).value = { formula: `SUM(C4:C${lastSummaryDataRow})` };
  totalAnnualRow.getCell(3).numFmt = USD_FORMAT;
  totalAnnualRow.getCell(4).value = { formula: `SUM(D4:D${lastSummaryDataRow})` };
  totalAnnualRow.getCell(4).numFmt = USD_FORMAT;
  totalAnnualRow.getCell(5).value = { formula: `SUM(E4:E${lastSummaryDataRow})` };
  totalAnnualRow.getCell(5).numFmt = USD_FORMAT;
  totalAnnualRow.getCell(6).value = {
    formula: `IF((D${totalAnnualRowIndex}+E${totalAnnualRowIndex})=0, 0, D${totalAnnualRowIndex}/(D${totalAnnualRowIndex}+E${totalAnnualRowIndex}))`,
  };
  totalAnnualRow.getCell(6).numFmt = PCT_FORMAT;

  for (let c = 1; c <= 6; c++) {
    const cell = totalAnnualRow.getCell(c);
    cell.fill = FILL_TOTAL_BLUE;
    cell.font = { bold: true };
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: c === 1 ? "left" : "right", vertical: "middle" };
  }

  // Monthly sheets (+ Sin Fecha if undated.length > 0)
  for (const { sheetName, items, totalRow, lastDataRow } of sectionMeta) {
    populateDetailSheet(workbook, sheetName, items, totalRow, lastDataRow);
  }

  return workbook.xlsx.writeBuffer();
}
