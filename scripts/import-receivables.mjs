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
      for (const s of parsed.sellers) {
        const existingRows = s.code
          ? await conn.query(
              "SELECT id FROM sellers WHERE company_id = ? AND code = ? LIMIT 1",
              [company.id, s.code],
            )
          : s.phone
            ? await conn.query(
                "SELECT id FROM sellers WHERE company_id = ? AND phone = ? LIMIT 1",
                [company.id, s.phone],
              )
            : await conn.query(
                "SELECT id FROM sellers WHERE company_id = ? AND name = ? LIMIT 1",
                [company.id, s.name],
              );

        if (existingRows.length > 0) {
          const sellerId = existingRows[0].id;
          await conn.query(
            "UPDATE sellers SET name = ?, phone = ?, updated_at = NOW(3) WHERE id = ?",
            [s.name, s.phone, sellerId],
          );
          sellerIdByKey.set(s.key, sellerId);
        } else {
          const sellerId = newId("sel");
          await conn.query(
            "INSERT INTO sellers (id, company_id, code, name, phone, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, NOW(3), NOW(3))",
            [sellerId, company.id, s.code, s.name, s.phone],
          );
          sellerIdByKey.set(s.key, sellerId);
        }
      }

      const customerIdByKey = new Map();
      for (const c of parsed.customers) {
        const existingRows = c.code
          ? await conn.query(
              "SELECT id FROM customers WHERE company_id = ? AND code = ? LIMIT 1",
              [company.id, c.code],
            )
          : await conn.query(
              "SELECT id FROM customers WHERE company_id = ? AND name = ? LIMIT 1",
              [company.id, c.name],
            );

        if (existingRows.length > 0) {
          const customerId = existingRows[0].id;
          await conn.query(
            "UPDATE customers SET name = ?, updated_at = NOW(3) WHERE id = ?",
            [c.name, customerId],
          );
          customerIdByKey.set(c.key, customerId);
        } else {
          const customerId = newId("cus");
          await conn.query(
            "INSERT INTO customers (id, company_id, code, name, active, created_at, updated_at) VALUES (?, ?, ?, ?, 1, NOW(3), NOW(3))",
            [customerId, company.id, c.code, c.name],
          );
          customerIdByKey.set(c.key, customerId);
        }
      }

      const maxRows = await conn.query(
        "SELECT COALESCE(MAX(number), 0) AS maxNum FROM pending_accounts WHERE company_id = ?",
        [company.id],
      );
      let nextNumber = Number(maxRows[0]?.maxNum ?? 0) + 1;

      let createdAccounts = 0;
      for (const row of parsed.receivables) {
        const customerId = customerIdByKey.get(row.customerKey) ?? null;
        const sellerId = sellerIdByKey.get(row.sellerKey) ?? null;

        const totalBs = round2(row.totalUsd * bcvRate);
        const paidBs = round2(row.paidUsd * bcvRate);
        const balanceBs = round2(row.balanceUsd * bcvRate);
        const observations = row.documentNumber
          ? `Mes: ${row.month} | Doc: ${row.documentNumber} | Vendedor Tel: ${row.sellerPhone}`
          : `Vendedor: ${row.sellerCode ? `${row.sellerCode} - ` : ""}${row.sellerName}`;

        await conn.query(
          `INSERT INTO pending_accounts (
            id, company_id, number, type, customer_id, seller_id, subject_name,
            status, total_usd, total_bs, paid_usd, paid_bs, balance_usd, balance_bs,
            due_date, note, observations, created_at, updated_at
          ) VALUES (?, ?, ?, 'RECEIVABLE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(3), NOW(3))`,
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
            row.dueDate,
            "Importado desde Excel (CxC)",
            observations,
          ],
        );
        createdAccounts += 1;
      }

      await conn.commit();
      console.log("Importación completada:", {
        sellersCount: sellerIdByKey.size,
        customersCount: customerIdByKey.size,
        createdAccounts,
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
