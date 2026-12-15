import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import mariadb from "mariadb";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

function deserializeValue(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === "string" && ISO_DATE_RE.test(v)) return new Date(v);
  if (typeof v === "object" && v.__type === "Buffer" && typeof v.base64 === "string") {
    return Buffer.from(v.base64, "base64");
  }
  return v;
}

async function main() {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL no está configurada en .env");

  const dataPath = path.join(process.cwd(), "prisma", "seed-data.json");
  if (!fs.existsSync(dataPath)) {
    throw new Error("No se encontró prisma/seed-data.json. Ejecuta primero: npm run db:seed:export");
  }

  const payload = JSON.parse(fs.readFileSync(dataPath, "utf8"));
  const tables = payload.tables || {};

  const url = new URL(raw);
  const conn = await mariadb.createConnection({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.slice(1),
    multipleStatements: false,
  });

  try {
    await conn.beginTransaction();
    await conn.query("SET FOREIGN_KEY_CHECKS = 0");

    for (const [table, rows] of Object.entries(tables)) {
      if (!Array.isArray(rows) || rows.length === 0) continue;

      const cols = Object.keys(rows[0]);
      const colList = cols.map((c) => `\`${c}\``).join(", ");
      const placeholders = `(${cols.map(() => "?").join(", ")})`;
      const updateList = cols.map((c) => `\`${c}\` = VALUES(\`${c}\`)`).join(", ");

      // Insertar por lotes de 200 filas para mayor velocidad
      const BATCH_SIZE = 200;
      for (let i = 0; i < rows.length; i += BATCH_SIZE) {
        const batch = rows.slice(i, i + BATCH_SIZE);
        const batchPlaceholders = batch.map(() => placeholders).join(", ");
        const values = [];
        for (const row of batch) {
          for (const col of cols) {
            values.push(deserializeValue(row[col]));
          }
        }
        const sql = `INSERT INTO \`${table}\` (${colList}) VALUES ${batchPlaceholders} ON DUPLICATE KEY UPDATE ${updateList}`;
        await conn.query(sql, values);
      }
      console.log(`Seeded ${table}: ${rows.length} registros`);
    }

    await conn.query("SET FOREIGN_KEY_CHECKS = 1");
    await conn.commit();
    console.log("Seed completado correctamente.");
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error("Error ejecutando seed:", err);
  process.exit(1);
});
