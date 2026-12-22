export {
  normalizeDocumentId,
  normalizePhone,
  parseCustomerCell,
  parseSellerCell,
  parseMoney,
  parseFlexibleMoney,
  parseExcelDate,
  parseReceivablesTsv,
  parseReceivablesFormat2Tsv,
  parseReceivablesFormat3Tsv,
  parseReceivablesAuto,
} from "../../scripts/lib/receivables-import.mjs";

export type ParsedCustomer = {
  key: string;
  code: string | null;
  name: string;
  documentId: string | null;
  phone: string | null;
  occurrences: number;
};

export type ParsedSeller = {
  key: string;
  code: string | null;
  name: string;
  phone: string | null;
  occurrences: number;
};

export type ParsedReceivableRow = {
  rowNumber: number;
  month?: string;
  documentNumber?: string;
  customerKey: string;
  customerCode: string | null;
  customerName: string;
  customerDocumentId?: string | null;
  customerPhone?: string | null;
  sellerKey: string;
  sellerCode: string | null;
  sellerName: string;
  sellerPhone?: string | null;
  status: "PENDING" | "PARTIAL" | "PAID";
  dueDate: string | null;
  totalUsd: number;
  paidUsd: number;
  balanceUsd: number;
};

export type ReceivablesParseResult = {
  customers: ParsedCustomer[];
  sellers: ParsedSeller[];
  receivables: ParsedReceivableRow[];
  stats: {
    totalRows: number;
    uniqueCustomers: number;
    duplicateCustomerRowsFiltered: number;
    uniqueSellers: number;
    totalUsd: number;
    paidUsd: number;
    balanceUsd: number;
  };
};
