export const USD_RATE_URL = "https://ve.dolarapi.com/v1/dolares/oficial";
export const EUR_RATE_URL = "https://ve.dolarapi.com/v1/euros/oficial";

export class BcvRateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BcvRateError";
  }
}

export type BcvRate = {
  rate: string;
  date: string;
  source: string;
  sourceUrl: string;
};

export type OfficialExchangeRates = {
  usd: BcvRate;
  eur: BcvRate;
};

export function parseOfficialRate(
  payload: unknown,
  currency: "USD" | "EUR",
  sourceUrl: string,
): BcvRate {
  if (typeof payload !== "object" || payload === null) {
    throw new BcvRateError(`La respuesta oficial para ${currency} no es válida.`);
  }

  const data = payload as Record<string, unknown>;
  const average = data.promedio;
  const rateText =
    typeof average === "number" && Number.isFinite(average)
      ? String(average)
      : typeof average === "string"
        ? average.trim()
        : "";
  const rate = Number(rateText.replace(",", "."));
  const updatedAt =
    typeof data.fechaActualizacion === "string" ? Date.parse(data.fechaActualizacion) : Number.NaN;
  const date =
    typeof data.fechaActualizacion === "string" &&
    /^\d{4}-\d{2}-\d{2}/.test(data.fechaActualizacion)
      ? data.fechaActualizacion.slice(0, 10)
      : "";
  const source =
    typeof data.fuente === "string" && typeof data.nombre === "string"
      ? `${data.fuente.trim()} - ${data.nombre.trim()}`
      : "";

  if (
    data.moneda !== currency ||
    !Number.isFinite(rate) ||
    rate <= 0 ||
    !Number.isFinite(updatedAt) ||
    !date ||
    !source
  ) {
    throw new BcvRateError(`La respuesta oficial para ${currency} no contiene tasa y fecha válidas.`);
  }

  return {
    rate: rateText.replace(",", "."),
    date,
    source,
    sourceUrl,
  };
}

async function fetchOfficialRate(currency: "USD" | "EUR", sourceUrl: string) {
  let response: Response;
  try {
    response = await fetch(sourceUrl, {
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8_000),
    });
  } catch (error) {
    throw new BcvRateError(`No se pudo consultar la tasa oficial ${currency}: ${String(error)}`);
  }

  if (!response.ok) {
    throw new BcvRateError(`La fuente oficial ${currency} respondió con el estado ${response.status}.`);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new BcvRateError(`La fuente oficial ${currency} devolvió JSON inválido.`);
  }

  return parseOfficialRate(payload, currency, sourceUrl);
}

export async function fetchOfficialRates(): Promise<OfficialExchangeRates> {
  const [usd, eur] = await Promise.all([
    fetchOfficialRate("USD", USD_RATE_URL),
    fetchOfficialRate("EUR", EUR_RATE_URL),
  ]);
  return { usd, eur };
}

export async function fetchBcvRate(): Promise<BcvRate> {
  return fetchOfficialRate("USD", USD_RATE_URL);
}
