import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import mariadb from "mariadb";

// Tablas en orden de dependencias (se excluyen sesiones/tokens efímeros).
const TABLES = [
  "companies",
  "company_roles",
  "users",
  "company_users",
  "super_admins",
  "customers",
  "sellers",
  "products",
  "recipe_components",
  "bank_accounts",
  "bank_payment_methods",
  "sales",
  "sale_items",
  "sale_payments",
  "inventory_movements",
  "pending_accounts",
  "pending_account_payments",
  "pending_account_follow_ups",
  "bank_movements",
  "expenses",
];

async function main() {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL no está configurada en .env");

  const url = new URL(raw);
  const conn = await mariadb.createConnection({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.slice(1),
  });

  const data = {};
  const counts = {};

  try {
    for (const table of TABLES) {
      const rows = await conn.query(`SELECT * FROM \`${table}\``);
      const cleanRows = rows.map((row) => {
        const obj = {};
        for (const [k, v] of Object.entries(row)) {
          if (typeof v === "bigint") obj[k] = Number(v);
          else if (Buffer.isBuffer(v)) obj[k] = { __type: "Buffer", base64: v.toString("base64") };
          else obj[k] = v;
        }
        return obj;
      });
      data[table] = cleanRows;
      counts[table] = cleanRows.length;
    }
  } finally {
    await conn.end();
  }

  const outPath = path.join(process.cwd(), "prisma", "seed-data.json");
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        tables: data,
      },
      null,
      2,
    ),
  );

  console.log("Seeder exportado en prisma/seed-data.json:");
  for (const [t, c] of Object.entries(counts)) {
    if (c > 0) console.log(`  - ${t}: ${c} registros`);
  }
}

main().catch((err) => {
  console.error("Error exportando seeder:", err);
  process.exit(1);
});
