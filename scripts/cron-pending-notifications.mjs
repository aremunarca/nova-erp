import "dotenv/config";

const baseUrl = (process.env.APP_URL || "http://127.0.0.1:3000").replace(/\/+$/, "");
const secret = process.env.CRON_SECRET || "";

async function main() {
  const url = `${baseUrl}/api/cron/pending-notifications`;
  const res = await fetch(url, {
    method: "POST",
    headers: secret ? { Authorization: `Bearer ${secret}` } : {},
  });
  const text = await res.text();
  if (!res.ok) {
    console.error(`[cron-pending-notifications] Error ${res.status}: ${text}`);
    process.exit(1);
  }
  console.log(`[cron-pending-notifications] OK: ${text}`);
}

main().catch((err) => {
  console.error("[cron-pending-notifications] Fallo:", err);
  process.exit(1);
});
