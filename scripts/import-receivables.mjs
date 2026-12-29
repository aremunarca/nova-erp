import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import mariadb from "mariadb";
import { parseReceivablesAuto } from "./lib/receivables-import.mjs";

function getArg(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx === -1) return undefined;
  return process.argv[idx + 1];
}

function hasFlag(flag) {
  return process.argv.includes(flag);
}

function newId(prefix) {
  return `${prefix}_${crypto.randomBytes(11).toString("hex")}`.slice(0, 30);
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function hasText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function codeCandidates(code) {
  if (!hasText(code)) return [];
  const trimmed = code.trim();
  const unpadded = trimmed.replace(/^0+(?=\d)/, "");
  return unpadded !== trimmed ? [trimmed, unpadded] : [trimmed];
}

async function createConnection() {
  const raw = process.env.DATABASE_URL;
  if (!raw) {
    throw new Error("DATABASE_URL no está configurada en .env.");
  }
  const url = new URL(raw);
  if (url.protocol !== "mysql:") {
    throw new Error("DATABASE_URL debe usar el protocolo mysql://.");
  }

  return mariadb.createConnection({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.slice(1),
    connectTimeout: 5_000,
    ...(url.searchParams.get("ssl") === "true" && {
      ssl: { rejectUnauthorized: true },
    }),
    ...(url.searchParams.get("allowPublicKeyRetrieval") === "true" && {
      allowPublicKeyRetrieval: true,
    }),
  });
}

async function main() {
  const filePath = path.resolve(
    process.cwd(),
    getArg("--file") ?? "scripts/data/cuentas-por-cobrar.tsv",
  );
  const dryRun = hasFlag("--dry-run");
  const onlyPending = hasFlag("--only-pending");
  const onlyCustomers = hasFlag("--only-customers");
  const outPath = getArg("--out");
  const companyIdArg = getArg("--company-id") ?? process.env.COMPANY_ID;
  const rateArg = Number(getArg("--rate") ?? process.env.BCV_RATE ?? "1");
  const bcvRate = Number.isFinite(rateArg) && rateArg > 0 ? rateArg : 1;

  if (!fs.existsSync(filePath)) {
    throw new Error(`No se encontró el archivo de datos: ${filePath}`);
  }

  const rawContent = fs.readFileSync(filePath, "utf8");
  const parsed = parseReceivablesAuto(rawContent, { onlyPending });

  console.log("=== Resumen de procesamiento ===");
  console.log(`Archivo: ${filePath} (Formato ${parsed.format})`);
  console.log(`Filas totales leídas: ${parsed.stats.totalRows}`);
  console.log(`Cuentas a registrar: ${parsed.receivables.length}`);
  console.log(`Clientes únicos (filtrados): ${parsed.stats.uniqueCustomers}`);
  console.log(`Registros de clientes repetidos filtrados: ${parsed.stats.duplicateCustomerRowsFiltered}`);
  console.log(`Vendedores únicos: ${parsed.stats.uniqueSellers}`);
  console.log(`Total facturado USD: $${parsed.stats.totalUsd.toLocaleString("en-US", { minimumFractionDigits: 2 })}`);
  console.log(`Total abonado USD: $${parsed.stats.paidUsd.toLocaleString("en-US", { minimumFractionDigits: 2 })}`);
  console.log(`Total saldo pendiente USD: $${parsed.stats.balanceUsd.toLocaleString("en-US", { minimumFractionDigits: 2 })}`);

  if (outPath) {
    const resolvedOut = path.resolve(process.cwd(), outPath);
    fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });
    fs.writeFileSync(resolvedOut, JSON.stringify(parsed, null, 2), "utf8");
    console.log(`JSON exportado en: ${resolvedOut}`);
  }

  if (dryRun) {
    console.log("\nModo --dry-run activo: no se realizaron escrituras en la base de datos.");
    console.log("Primeros 5 vendedores:", parsed.sellers.slice(0, 5));
    console.log("Primeros 5 clientes:", parsed.customers.slice(0, 5));
    return;
  }

  const conn = await createConnection();
  try {
    const companies = companyIdArg
      ? await conn.query("SELECT id, name FROM companies WHERE id = ? LIMIT 1", [companyIdArg])
      : await conn.query("SELECT id, name FROM companies WHERE active = 1 ORDER BY created_at ASC LIMIT 1");

    const company = companies[0];
    if (!company) {
      throw new Error("No se encontró ninguna empresa activa para asociar los registros.");
    }

    console.log(`\nImportando en empresa: ${company.name} (${company.id}) con tasa Bs./$: ${bcvRate}`);
    await conn.beginTransaction();

    try {
      const sellerIdByKey = new Map();
      let createdSellers = 0;
      let updatedSellers = 0;

      for (const s of parsed.sellers) {
        let existingRows = [];
        const sellerCodes = codeCandidates(s.code);
        if (sellerCodes.length > 0) {
          existingRows =
            sellerCodes.length > 1
              ? await conn.query(
                  "SELECT id, code, name, phone FROM sellers WHERE company_id = ? AND code IN (?, ?) LIMIT 1",
                  [company.id, sellerCodes[0], sellerCodes[1]],
                )
              : await conn.query(
                  "SELECT id, code, name, phone FROM sellers WHERE company_id = ? AND code = ? LIMIT 1",
                  [company.id, sellerCodes[0]],
                );
        }
        if (existingRows.length === 0 && s.phone) {
          existingRows = await conn.query(
            "SELECT id, code, name, phone FROM sellers WHERE company_id = ? AND phone = ? LIMIT 1",
            [company.id, s.phone],
          );
        }
        if (existingRows.length === 0 && s.name) {
          existingRows = await conn.query(
            "SELECT id, code, name, phone FROM sellers WHERE company_id = ? AND LOWER(TRIM(name)) = LOWER(?) LIMIT 1",
            [company.id, s.name],
          );
        }

        if (existingRows.length > 0) {
          const existing = existingRows[0];
          const sellerId = existing.id;
          let nextCode = hasText(existing.code) ? existing.code : s.code;
          if (!hasText(existing.code) && s.code) {
            const dupCode = await conn.query(
              "SELECT id FROM sellers WHERE company_id = ? AND code = ? AND id <> ? LIMIT 1",
              [company.id, s.code, sellerId],
            );
            if (dupCode.length > 0) nextCode = existing.code;
          }
          const nextName = hasText(existing.name) ? existing.name : s.name;
          const nextPhone = hasText(existing.phone) ? existing.phone : s.phone;

          if (
            nextCode !== existing.code ||
            nextName !== existing.name ||
            nextPhone !== existing.phone
          ) {
            await conn.query(
              "UPDATE sellers SET code = ?, name = ?, phone = ?, updated_at = NOW(3) WHERE id = ?",
              [nextCode, nextName, nextPhone, sellerId],
            );
            updatedSellers += 1;
          }
          sellerIdByKey.set(s.key, sellerId);
        } else {
          const sellerId = newId("sel");
          await conn.query(
            "INSERT INTO sellers (id, company_id, code, name, phone, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, NOW(3), NOW(3))",
            [sellerId, company.id, s.code, s.name, s.phone],
          );
          sellerIdByKey.set(s.key, sellerId);
          createdSellers += 1;
        }
      }

      const customerIdByKey = new Map();
      let createdCustomers = 0;
      let updatedCustomers = 0;
      let unchangedCustomers = 0;

      for (const c of parsed.customers) {
        let existingRows = [];
        const custCodes = codeCandidates(c.code);
        if (custCodes.length > 0) {
          existingRows =
            custCodes.length > 1
              ? await conn.query(
                  "SELECT id, code, name, document_id, phone FROM customers WHERE company_id = ? AND code IN (?, ?) LIMIT 1",
                  [company.id, custCodes[0], custCodes[1]],
                )
              : await conn.query(
                  "SELECT id, code, name, document_id, phone FROM customers WHERE company_id = ? AND code = ? LIMIT 1",
                  [company.id, custCodes[0]],
                );
        }
        if (existingRows.length === 0 && c.documentId) {
          existingRows = await conn.query(
            "SELECT id, code, name, document_id, phone FROM customers WHERE company_id = ? AND document_id = ? LIMIT 1",
            [company.id, c.documentId],
          );
        }
        if (existingRows.length === 0 && c.name) {
          existingRows = await conn.query(
            "SELECT id, code, name, document_id, phone FROM customers WHERE company_id = ? AND LOWER(TRIM(name)) = LOWER(?) LIMIT 1",
            [company.id, c.name],
          );
        }

        if (existingRows.length > 0) {
          const existing = existingRows[0];
          const customerId = existing.id;

          let nextCode = hasText(existing.code) ? existing.code : c.code;
          if (!hasText(existing.code) && c.code) {
            const dupCode = await conn.query(
              "SELECT id FROM customers WHERE company_id = ? AND code = ? AND id <> ? LIMIT 1",
              [company.id, c.code, customerId],
            );
            if (dupCode.length > 0) {
              console.warn(
                `[Aviso] Código "${c.code}" ya pertenece a otro cliente; se omite para "${c.name}".`,
              );
              nextCode = existing.code;
            }
          }

          let nextDocumentId = hasText(existing.document_id) ? existing.document_id : c.documentId;
          if (!hasText(existing.document_id) && c.documentId) {
            const dupDoc = await conn.query(
              "SELECT id FROM customers WHERE company_id = ? AND document_id = ? AND id <> ? LIMIT 1",
              [company.id, c.documentId, customerId],
            );
            if (dupDoc.length > 0) {
              console.warn(
                `[Aviso] Documento "${c.documentId}" ya pertenece a otro cliente; se omite para "${c.name}".`,
              );
              nextDocumentId = existing.document_id;
            }
          }

          const nextName = hasText(existing.name) ? existing.name : c.name;
          const nextPhone = hasText(existing.phone) ? existing.phone : c.phone;

          if (
            nextCode !== existing.code ||
            nextName !== existing.name ||
            nextDocumentId !== existing.document_id ||
            nextPhone !== existing.phone
          ) {
            await conn.query(
              "UPDATE customers SET code = ?, name = ?, document_id = ?, phone = ?, updated_at = NOW(3) WHERE id = ?",
              [nextCode, nextName, nextDocumentId, nextPhone, customerId],
            );
            updatedCustomers += 1;
          } else {
            unchangedCustomers += 1;
          }
          customerIdByKey.set(c.key, customerId);
        } else {
          let insertDocumentId = c.documentId ?? null;
          if (insertDocumentId) {
            const dupDoc = await conn.query(
              "SELECT id FROM customers WHERE company_id = ? AND document_id = ? LIMIT 1",
              [company.id, insertDocumentId],
            );
            if (dupDoc.length > 0) {
              console.warn(
                `[Aviso] Documento "${insertDocumentId}" ya pertenece a otro cliente; se inserta "${c.name}" sin documento.`,
              );
              insertDocumentId = null;
            }
          }

          const customerId = newId("cus");
          await conn.query(
            "INSERT INTO customers (id, company_id, code, name, document_id, phone, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, NOW(3), NOW(3))",
            [customerId, company.id, c.code, c.name, insertDocumentId, c.phone ?? null],
          );
          customerIdByKey.set(c.key, customerId);
          createdCustomers += 1;
        }
      }

      const maxRows = await conn.query(
        "SELECT COALESCE(MAX(number), 0) AS maxNum FROM pending_accounts WHERE company_id = ?",
        [company.id],
      );
      let nextNumber = Number(maxRows[0]?.maxNum ?? 0) + 1;

      let createdAccounts = 0;
      let updatedAccounts = 0;
      let skippedExistingAccounts = 0;

      for (const row of parsed.receivables) {
        const customerId = customerIdByKey.get(row.customerKey) ?? null;
        const sellerId = sellerIdByKey.get(row.sellerKey) ?? null;

        const totalBs = round2(row.totalUsd * bcvRate);
        const paidBs = round2(row.paidUsd * bcvRate);
        const balanceBs = round2(row.balanceUsd * bcvRate);
        const sellerLabel = `${row.sellerCode ? `${row.sellerCode} - ` : ""}${row.sellerName}${row.sellerPhone ? ` (${row.sellerPhone})` : ""}`;
        const observations = row.documentNumber
          ? `Mes: ${row.month || "-"} | Doc: ${row.documentNumber} | Vendedor: ${sellerLabel}`
          : `Vendedor: ${sellerLabel}`;

        if (row.documentNumber) {
          const existingAccRows = await conn.query(
            `SELECT id, customer_id, seller_id, subject_name, document_number, issue_date, due_date, observations
             FROM pending_accounts
             WHERE company_id = ? AND (document_number = ? OR observations LIKE ? OR observations LIKE ?)
             LIMIT 1`,
            [company.id, row.documentNumber, `%Doc: ${row.documentNumber} |%`, `%Doc: ${row.documentNumber}`],
          );

          if (existingAccRows.length > 0) {
            const existingAcc = existingAccRows[0];
            const nextCustomerId = existingAcc.customer_id ?? customerId;
            const nextSellerId = existingAcc.seller_id ?? sellerId;
            const nextSubjectName = hasText(existingAcc.subject_name)
              ? existingAcc.subject_name
              : row.customerName;
            const nextDocumentNumber = hasText(existingAcc.document_number)
              ? existingAcc.document_number
              : row.documentNumber;
            const nextIssueDate = existingAcc.issue_date ?? row.dueDate;
            const nextDueDate = existingAcc.due_date ?? row.dueDate;
            const nextObservations = hasText(existingAcc.observations)
              ? existingAcc.observations
              : observations;

            if (
              nextCustomerId !== existingAcc.customer_id ||
              nextSellerId !== existingAcc.seller_id ||
              nextSubjectName !== existingAcc.subject_name ||
              nextDocumentNumber !== existingAcc.document_number ||
              nextIssueDate !== existingAcc.issue_date ||
              nextDueDate !== existingAcc.due_date ||
              nextObservations !== existingAcc.observations
            ) {
              await conn.query(
                `UPDATE pending_accounts
                 SET customer_id = ?, seller_id = ?, subject_name = ?, document_number = ?, issue_date = ?, due_date = ?, observations = ?, updated_at = NOW(3)
                 WHERE id = ?`,
                [
                  nextCustomerId,
                  nextSellerId,
                  nextSubjectName,
                  nextDocumentNumber,
                  nextIssueDate,
                  nextDueDate,
                  nextObservations,
                  existingAcc.id,
                ],
              );
              updatedAccounts += 1;
            } else {
              skippedExistingAccounts += 1;
            }
            continue;
          }
        }

        if (onlyCustomers) {
          continue;
        }

        await conn.query(
          `INSERT INTO pending_accounts (
            id, company_id, number, type, customer_id, seller_id, subject_name,
            status, total_usd, total_bs, paid_usd, paid_bs, balance_usd, balance_bs,
            document_number, issue_date, due_date, note, observations, created_at, updated_at
          ) VALUES (?, ?, ?, 'RECEIVABLE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(3), NOW(3))`,
          [
            newId("pnd"),
            company.id,
            nextNumber++,
            customerId,
            sellerId,
            row.customerName,
            row.status,
            row.totalUsd.toFixed(2),
            totalBs.toFixed(2),
            row.paidUsd.toFixed(2),
            paidBs.toFixed(2),
            row.balanceUsd.toFixed(2),
            balanceBs.toFixed(2),
            row.documentNumber ?? null,
            row.dueDate ?? null,
            row.dueDate ?? null,
            "Importado desde Excel (CxC)",
            observations,
          ],
        );
        createdAccounts += 1;
      }

      await conn.commit();
      console.log("Importación completada:", {
        createdSellers,
        updatedSellers,
        createdCustomers,
        updatedCustomers,
        unchangedCustomers,
        createdAccounts,
        updatedAccounts,
        skippedExistingAccounts,
      });
    } catch (err) {
      await conn.rollback();
      throw err;
    }
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error("Error en import-receivables:", err);
  process.exit(1);
});
