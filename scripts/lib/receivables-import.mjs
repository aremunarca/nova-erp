function normalizeSpaces(value) {
  return value.replace(/\s+/g, " ").trim();
}

function stripRedundantParenthetical(name) {
  const match = name.match(/^(.*?)\s*\(([^()]+)\)$/);
  if (!match) return name;
  const base = normalizeSpaces(match[1]);
  const inner = normalizeSpaces(match[2]);
  if (base.toUpperCase() === inner.toUpperCase()) {
    return base;
  }
  return name;
}

export function parseCustomerCell(raw) {
  const cleaned = normalizeSpaces(raw);
  const match = cleaned.match(/^(\d{3,10})\s*-\s*(.+)$/);
  if (match) {
    const code = match[1].trim();
    const name = stripRedundantParenthetical(normalizeSpaces(match[2]));
    return {
      code,
      name,
      key: `code:${code}`,
    };
  }
  const name = stripRedundantParenthetical(cleaned);
  return {
    code: null,
    name,
    key: `name:${name.toUpperCase()}`,
  };
}

export function normalizeDocumentId(raw) {
  if (raw == null) return null;
  const cleaned = normalizeSpaces(String(raw));
  if (!cleaned) return null;
  if (/^(?:n\/?[da]|no\s*sale|s\/?n|-+|\.)$/i.test(cleaned)) {
    return null;
  }
  return cleaned.toUpperCase().slice(0, 32);
}

export function normalizePhone(raw) {
  if (raw == null) return null;
  const cleaned = normalizeSpaces(String(raw));
  if (!cleaned) return null;
  if (/^(?:n\/?[da]|no\s*sale|s\/?n|-+|\.)$/i.test(cleaned)) {
    return null;
  }
  return cleaned.slice(0, 40);
}

export function parseSellerCell(raw) {
  const cleaned = normalizeSpaces(raw);
  const match = cleaned.match(/^(\d{1,10})\s*-\s*(.+)$/);
  const code = match ? match[1].trim().padStart(5, "0") : null;
  let rest = match ? normalizeSpaces(match[2]) : cleaned;

  const phoneRegex = /(?:04\d{2}|02\d{2})[-\s]?\d{7}(?:\s*\/\s*(?:04\d{2}|02\d{2})[-\s]?\d{7})*/g;
  const phoneMatches = rest.match(phoneRegex);
  const phone = phoneMatches ? normalizeSpaces(phoneMatches.join(" / ")) : null;

  if (phoneMatches) {
    for (const p of phoneMatches) {
      rest = rest.replace(p, " ");
    }
  }

  const name = normalizeSpaces(rest.replace(/^[-–/\s]+|[-–/\s]+$/g, "")) || "SIN NOMBRE";
  return {
    code,
    name,
    phone,
    key: code ? `code:${code}` : `name:${name.toUpperCase()}`,
  };
}

export function parseMoney(raw) {
  const cleaned = raw.replace(/,/g, "").trim();
  if (!cleaned) return 0;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) {
    throw new Error(`Monto inválido: "${raw}"`);
  }
  return Math.round(num * 100) / 100;
}

export function parseFlexibleMoney(raw, options = {}) {
  const allowNegative = Boolean(options.allowNegative);
  const cleaned = raw.replace(/\$/g, "").replace(/\s+/g, "").trim();
  if (!cleaned) return 0;

  const isNegative = cleaned.startsWith("-");
  const unsigned = isNegative ? cleaned.slice(1) : cleaned;

  const lastDot = unsigned.lastIndexOf(".");
  const lastComma = unsigned.lastIndexOf(",");
  const lastSep = Math.max(lastDot, lastComma);

  let normalized = unsigned;
  if (lastSep !== -1) {
    const decimals = unsigned.slice(lastSep + 1);
    if (decimals.length <= 2 && /^\d+$/.test(decimals)) {
      const intPart = unsigned.slice(0, lastSep).replace(/[.,]/g, "");
      normalized = `${intPart || "0"}.${decimals}`;
    } else {
      normalized = unsigned.replace(/[.,]/g, "");
    }
  }

  const num = Number(normalized) * (isNegative ? -1 : 1);
  if (!Number.isFinite(num) || (!allowNegative && num < 0)) {
    throw new Error(`Monto inválido: "${raw}"`);
  }
  return Math.round(num * 100) / 100;
}

export function parseExcelDate(raw) {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  const match = cleaned.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) {
    throw new Error(`Fecha inválida (esperado M/D/YYYY): "${raw}"`);
  }
  const month = Number(match[1]);
  const day = Number(match[2]);
  const year = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    throw new Error(`Fecha fuera de rango: "${raw}"`);
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function parseReceivablesTsv(content) {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  const customerMap = new Map();
  const sellerMap = new Map();
  const receivables = [];

  let totalUsdSum = 0;
  let paidUsdSum = 0;
  let balanceUsdSum = 0;

  lines.forEach((line, index) => {
    const cols = line.split("\t");
    if (cols.length < 7) {
      throw new Error(`Fila ${index + 1} no tiene 7 columnas separadas por tabulador.`);
    }

    const [colCustomer, colSeller, colStatus, colDate, colTotal, colPaid, colBalance] = cols;
    const customer = parseCustomerCell(colCustomer);
    const seller = parseSellerCell(colSeller);

    const existingCustomer = customerMap.get(customer.key);
    if (existingCustomer) {
      existingCustomer.occurrences += 1;
    } else {
      customerMap.set(customer.key, {
        key: customer.key,
        code: customer.code,
        name: customer.name,
        documentId: null,
        phone: null,
        occurrences: 1,
      });
    }

    const existingSeller = sellerMap.get(seller.key);
    if (existingSeller) {
      existingSeller.occurrences += 1;
      if (!existingSeller.phone && seller.phone) {
        existingSeller.phone = seller.phone;
      }
    } else {
      sellerMap.set(seller.key, {
        key: seller.key,
        code: seller.code,
        name: seller.name,
        phone: seller.phone,
        occurrences: 1,
      });
    }

    const totalUsd = parseMoney(colTotal);
    const paidUsd = parseMoney(colPaid);
    const balanceUsd = parseMoney(colBalance);
    const statusText = normalizeSpaces(colStatus).toLowerCase();
    const status = paidUsd > 0 || statusText.includes("parcial") ? "PARTIAL" : "PENDING";
    const dueDate = parseExcelDate(colDate);

    totalUsdSum += totalUsd;
    paidUsdSum += paidUsd;
    balanceUsdSum += balanceUsd;

    receivables.push({
      rowNumber: index + 1,
      customerKey: customer.key,
      customerCode: customer.code,
      customerName: customer.name,
      sellerKey: seller.key,
      sellerCode: seller.code,
      sellerName: seller.name,
      status,
      dueDate,
      totalUsd,
      paidUsd,
      balanceUsd,
    });
  });

  const customers = [...customerMap.values()].sort((a, b) =>
    (a.code ?? a.name).localeCompare(b.code ?? b.name),
  );
  const sellers = [...sellerMap.values()].sort((a, b) =>
    (a.code ?? a.name).localeCompare(b.code ?? b.name),
  );

  return {
    customers,
    sellers,
    receivables,
    stats: {
      totalRows: receivables.length,
      uniqueCustomers: customers.length,
      duplicateCustomerRowsFiltered: receivables.length - customers.length,
      uniqueSellers: sellers.length,
      totalUsd: Math.round(totalUsdSum * 100) / 100,
      paidUsd: Math.round(paidUsdSum * 100) / 100,
      balanceUsd: Math.round(balanceUsdSum * 100) / 100,
    },
  };
}

export function parseReceivablesFormat2Tsv(content, options = {}) {
  const onlyPending = Boolean(options.onlyPending);
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  const customerMap = new Map();
  const sellerMap = new Map();
  const receivables = [];

  let totalUsdSum = 0;
  let paidUsdSum = 0;
  let balanceUsdSum = 0;
  let skippedCancelled = 0;
  let skippedPaid = 0;

  lines.forEach((line, index) => {
    const cols = line.split("\t");
    if (cols.length < 9) {
      throw new Error(`Fila ${index + 1} no tiene 9 columnas separadas por tabulador.`);
    }

    const [colMonth, colDoc, colDate, colCustomer, colSellerPhone, colStatus, colTotal, colPaid, colBalance] = cols;
    const statusText = normalizeSpaces(colStatus).toLowerCase();
    const isCancelled = statusText === "anulado";

    const customer = parseCustomerCell(colCustomer);
    const existingCustomer = customerMap.get(customer.key);
    if (existingCustomer) {
      existingCustomer.occurrences += 1;
    } else {
      customerMap.set(customer.key, {
        key: customer.key,
        code: null,
        name: customer.name,
        documentId: null,
        phone: null,
        occurrences: 1,
      });
    }

    const phone = normalizeSpaces(colSellerPhone);
    const sellerKey = `phone:${phone}`;
    const existingSeller = sellerMap.get(sellerKey);
    if (existingSeller) {
      existingSeller.occurrences += 1;
    } else {
      sellerMap.set(sellerKey, {
        key: sellerKey,
        code: null,
        name: phone,
        phone,
        occurrences: 1,
      });
    }

    if (isCancelled) {
      skippedCancelled += 1;
      return;
    }

    const totalUsd = parseFlexibleMoney(colTotal);
    const paidUsd = parseFlexibleMoney(colPaid);
    const balanceUsd = parseFlexibleMoney(colBalance);

    if (onlyPending && balanceUsd <= 0) {
      skippedPaid += 1;
      return;
    }

    const status = balanceUsd <= 0 ? "PAID" : paidUsd > 0 ? "PARTIAL" : "PENDING";
    const dueDate = parseExcelDate(colDate);

    totalUsdSum += totalUsd;
    paidUsdSum += paidUsd;
    balanceUsdSum += balanceUsd;

    receivables.push({
      rowNumber: index + 1,
      month: normalizeSpaces(colMonth),
      documentNumber: normalizeSpaces(colDoc),
      customerKey: customer.key,
      customerCode: null,
      customerName: customer.name,
      sellerKey,
      sellerCode: null,
      sellerName: phone,
      sellerPhone: phone,
      status,
      dueDate,
      totalUsd,
      paidUsd,
      balanceUsd,
    });
  });

  const customers = [...customerMap.values()].sort((a, b) => a.name.localeCompare(b.name));
  const sellers = [...sellerMap.values()].sort((a, b) => a.name.localeCompare(b.name));

  return {
    customers,
    sellers,
    receivables,
    stats: {
      totalRows: lines.length,
      importedRows: receivables.length,
      skippedCancelled,
      skippedPaid,
      uniqueCustomers: customers.length,
      duplicateCustomerRowsFiltered: lines.length - customers.length,
      uniqueSellers: sellers.length,
      totalUsd: Math.round(totalUsdSum * 100) / 100,
      paidUsd: Math.round(paidUsdSum * 100) / 100,
      balanceUsd: Math.round(balanceUsdSum * 100) / 100,
    },
  };
}

export function parseReceivablesFormat3Tsv(content, options = {}) {
  const onlyPending = Boolean(options.onlyPending);
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  const customerMap = new Map();
  const sellerMap = new Map();
  const receivables = [];

  let totalUsdSum = 0;
  let paidUsdSum = 0;
  let balanceUsdSum = 0;
  let skippedCancelled = 0;
  let skippedPaid = 0;
  let headerSkipped = 0;

  lines.forEach((line, index) => {
    const cols = line.split("\t");
    if (cols.length < 11) {
      throw new Error(`Fila ${index + 1} no tiene 11 columnas separadas por tabulador.`);
    }

    const [
      colMonth,
      colDoc,
      colDate,
      colCustomer,
      colSeller,
      colDocumentId,
      colPhone,
      colStatus,
      colTotal,
      colPaid,
      colBalance,
    ] = cols;

    if (
      index === 0 &&
      normalizeSpaces(colCustomer).toLowerCase() === "cliente" &&
      normalizeSpaces(colDoc).toLowerCase() === "nota"
    ) {
      headerSkipped = 1;
      return;
    }

    const statusText = normalizeSpaces(colStatus).toLowerCase();
    const isCancelled = statusText === "anulado";

    const customer = parseCustomerCell(colCustomer);
    const customerDocumentId = normalizeDocumentId(colDocumentId);
    const customerPhone = normalizePhone(colPhone);

    const existingCustomer = customerMap.get(customer.key);
    if (existingCustomer) {
      existingCustomer.occurrences += 1;
      if (!existingCustomer.documentId && customerDocumentId) {
        existingCustomer.documentId = customerDocumentId;
      }
      if (!existingCustomer.phone && customerPhone) {
        existingCustomer.phone = customerPhone;
      }
    } else {
      customerMap.set(customer.key, {
        key: customer.key,
        code: customer.code,
        name: customer.name,
        documentId: customerDocumentId,
        phone: customerPhone,
        occurrences: 1,
      });
    }

    const seller = parseSellerCell(colSeller);
    const existingSeller = sellerMap.get(seller.key);
    if (existingSeller) {
      existingSeller.occurrences += 1;
      if (!existingSeller.phone && seller.phone) {
        existingSeller.phone = seller.phone;
      }
    } else {
      sellerMap.set(seller.key, {
        key: seller.key,
        code: seller.code,
        name: seller.name,
        phone: seller.phone,
        occurrences: 1,
      });
    }

    if (isCancelled) {
      skippedCancelled += 1;
      return;
    }

    const totalUsd = parseFlexibleMoney(colTotal);
    const paidUsd = parseFlexibleMoney(colPaid);
    const rawBalanceUsd = parseFlexibleMoney(colBalance, { allowNegative: true });
    const balanceUsd = rawBalanceUsd <= 0 ? 0 : rawBalanceUsd;

    if (onlyPending && balanceUsd <= 0) {
      skippedPaid += 1;
      return;
    }

    const status = balanceUsd <= 0 ? "PAID" : paidUsd > 0 ? "PARTIAL" : "PENDING";
    const dueDate = parseExcelDate(colDate);

    totalUsdSum += totalUsd;
    paidUsdSum += paidUsd;
    balanceUsdSum += balanceUsd;

    receivables.push({
      rowNumber: index + 1,
      month: normalizeSpaces(colMonth),
      documentNumber: normalizeSpaces(colDoc),
      customerKey: customer.key,
      customerCode: customer.code,
      customerName: customer.name,
      customerDocumentId,
      customerPhone,
      sellerKey: seller.key,
      sellerCode: seller.code,
      sellerName: seller.name,
      sellerPhone: seller.phone,
      status,
      dueDate,
      totalUsd,
      paidUsd,
      balanceUsd,
    });
  });

  const customers = [...customerMap.values()].sort((a, b) =>
    (a.code ?? a.name).localeCompare(b.code ?? b.name),
  );
  const sellers = [...sellerMap.values()].sort((a, b) =>
    (a.code ?? a.name).localeCompare(b.code ?? b.name),
  );

  const dataRows = lines.length - headerSkipped;
  return {
    customers,
    sellers,
    receivables,
    stats: {
      totalRows: dataRows,
      importedRows: receivables.length,
      skippedCancelled,
      skippedPaid,
      uniqueCustomers: customers.length,
      duplicateCustomerRowsFiltered: dataRows - customers.length,
      uniqueSellers: sellers.length,
      totalUsd: Math.round(totalUsdSum * 100) / 100,
      paidUsd: Math.round(paidUsdSum * 100) / 100,
      balanceUsd: Math.round(balanceUsdSum * 100) / 100,
    },
  };
}

export function parseReceivablesAuto(content, options = {}) {
  const firstLine = content
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .find((l) => l.trim().length > 0);
  if (!firstLine) {
    throw new Error("El archivo está vacío.");
  }
  const colCount = firstLine.split("\t").length;
  if (colCount >= 11) {
    return { format: 3, ...parseReceivablesFormat3Tsv(content, options) };
  }
  if (colCount >= 9) {
    return { format: 2, ...parseReceivablesFormat2Tsv(content, options) };
  }
  return { format: 1, ...parseReceivablesTsv(content) };
}
