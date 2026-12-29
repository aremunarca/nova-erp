import "dotenv/config";
import mariadb from "mariadb";

function extractDocumentNumber(observations) {
  if (typeof observations !== "string" || !observations.trim()) return null;
  const match = observations.match(/Doc:\s*([^|]+)/i);
  if (!match) return null;
  const cleaned = match[1].trim();
  return cleaned ? cleaned.slice(0, 60) : null;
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
  const conn = await createConnection();
  try {
    await conn.beginTransaction();
    try {
      const docRows = await conn.query(
        `SELECT id, observations
         FROM pending_accounts
         WHERE document_number IS NULL AND observations LIKE '%Doc:%'`,
      );

      let updatedDocNumbers = 0;
      for (const row of docRows) {
        const docNumber = extractDocumentNumber(row.observations);
        if (!docNumber) continue;
        await conn.query(
          `UPDATE pending_accounts
           SET document_number = ?, updated_at = NOW(3)
           WHERE id = ?`,
          [docNumber, row.id],
        );
        updatedDocNumbers += 1;
      }

      const issueDateResult = await conn.query(
        `UPDATE pending_accounts
         SET issue_date = due_date, updated_at = NOW(3)
         WHERE issue_date IS NULL AND due_date IS NOT NULL`,
      );
      const updatedIssueDates = Number(issueDateResult.affectedRows ?? 0);

      await conn.commit();

      const summary = await conn.query(
        `SELECT
           COUNT(*) AS total,
           SUM(document_number IS NOT NULL) AS with_doc,
           SUM(issue_date IS NOT NULL) AS with_issue_date,
           SUM(issue_date IS NULL) AS without_issue_date
         FROM pending_accounts`,
      );

      const byMonth = await conn.query(
        `SELECT
           YEAR(issue_date) AS year,
           MONTH(issue_date) AS month,
           COUNT(*) AS count,
           SUM(total_usd) AS total_usd,
           SUM(paid_usd) AS paid_usd,
           SUM(balance_usd) AS balance_usd
         FROM pending_accounts
         GROUP BY YEAR(issue_date), MONTH(issue_date)
         ORDER BY year IS NULL, year, month`,
      );

      console.log("Backfill completado:", {
        updatedDocNumbers,
        updatedIssueDates,
        summary: summary[0],
      });
      console.log("Distribución mensual por issue_date:");
      for (const r of byMonth) {
        const label = r.year === null ? "Sin Fecha" : `${r.year}-${String(r.month).padStart(2, "0")}`;
        console.log(
          `  ${label}: ${r.count} notas | Primer Cobro: $${Number(r.total_usd).toFixed(2)} | Cobrado: $${Number(r.paid_usd).toFixed(2)} | Pendiente: $${Number(r.balance_usd).toFixed(2)}`,
        );
      }
    } catch (err) {
      await conn.rollback();
      throw err;
    }
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error("Error en backfill-pending-account-notes:", err);
  process.exit(1);
});
