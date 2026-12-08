import { connection } from "next/server";
import { fetchOfficialRates } from "@/lib/bcv-rate";

const noCacheHeaders = { "Cache-Control": "no-store" };

export async function GET() {
  await connection();

  try {
    const rates = await fetchOfficialRates();
    return Response.json({ ...rates.usd, ...rates }, { headers: noCacheHeaders });
  } catch (error) {
    console.error("GET /api/exchange-rate failed", error);
    return Response.json(
      { error: "No se pudo consultar la tasa oficial del BCV. Inténtalo nuevamente." },
      { status: 503, headers: noCacheHeaders },
    );
  }
}
