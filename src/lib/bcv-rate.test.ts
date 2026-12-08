import { describe, expect, it } from "vitest";
import {
  BcvRateError,
  EUR_RATE_URL,
  parseOfficialRate,
  USD_RATE_URL,
} from "./bcv-rate";

describe("parseOfficialRate", () => {
  it("uses the official DolarAPI endpoints for USD and EUR", () => {
    expect(USD_RATE_URL).toBe("https://ve.dolarapi.com/v1/dolares/oficial");
    expect(EUR_RATE_URL).toBe("https://ve.dolarapi.com/v1/euros/oficial");
  });

  it("reads the average, currency, source, and update date", () => {
    expect(
      parseOfficialRate(
        {
          moneda: "USD",
          fuente: "BCV",
          nombre: "Oficial",
          promedio: 36.5,
          fechaActualizacion: "2025-02-01T10:00:00.000Z",
        },
        "USD",
        USD_RATE_URL,
      ),
    ).toEqual({
      rate: "36.5",
      date: "2025-02-01",
      source: "BCV - Oficial",
      sourceUrl: USD_RATE_URL,
    });
  });

  it("rejects a mismatched currency or invalid rate and date", () => {
    expect(() =>
      parseOfficialRate(
        {
          moneda: "EUR",
          fuente: "BCV",
          nombre: "Oficial",
          promedio: 0,
          fechaActualizacion: "not-a-date",
        },
        "USD",
        USD_RATE_URL,
      ),
    ).toThrow(BcvRateError);
  });
});
