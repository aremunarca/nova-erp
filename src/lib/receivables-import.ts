export {
  parseCustomerCell,
  parseSellerCell,
  parseMoney,
  parseFlexibleMoney,
  parseExcelDate,
  parseReceivablesTsv,
  parseReceivablesFormat2Tsv,
  parseReceivablesAuto,
} from "../../scripts/lib/receivables-import.mjs";

export type ParsedCustomer = {
  key: string;
  code: string | null;
  name: string;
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
  customerKey: string;
  customerCode: string | null;
  customerName: string;
  sellerKey: string;
  sellerCode: string | null;
  sellerName: string;
  status: "PENDING" | "PARTIAL";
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
