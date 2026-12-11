"use client";

import { useEffect, useMemo, useState } from "react";
import { SearchableSelect } from "@/components/searchable-select";

type OfficialRatesPayload = {
  rate?: string;
  usd?: { rate: string };
  eur?: { rate: string };
};

type ExchangeRateSelectProps = {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  ariaLabel?: string;
  usdRate?: string | null;
  eurRate?: string | null;
  placeholder?: string;
};

export function ExchangeRateSelect({
  value,
  onChange,
  disabled = false,
  ariaLabel = "Tasa de cambio (Bs./$)",
  usdRate: externalUsdRate,
  eurRate: externalEurRate,
  placeholder = "Seleccionar tasa BCV...",
}: ExchangeRateSelectProps) {
  const [fetchedUsd, setFetchedUsd] = useState<string | null>(null);
  const [fetchedEur, setFetchedEur] = useState<string | null>(null);

  useEffect(() => {
    if (externalUsdRate && externalEurRate) {
      return;
    }
    let active = true;
    fetch("/api/exchange-rate", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: OfficialRatesPayload | null) => {
        if (!active || !data) return;
        const usd = data.usd?.rate ?? data.rate ?? null;
        const eur = data.eur?.rate ?? null;
        setFetchedUsd(usd);
        setFetchedEur(eur);
      })
      .catch(() => {
        // Ignore network errors; fallback to empty options
      });
    return () => {
      active = false;
    };
  }, [externalUsdRate, externalEurRate]);

  const usdRate = externalUsdRate ?? fetchedUsd;
  const eurRate = externalEurRate ?? fetchedEur;

  const options = useMemo(() => {
    const list: { value: string; label: string; keywords?: string }[] = [];
    if (usdRate && Number(usdRate) > 0) {
      list.push({
        value: usdRate,
        label: `BCV/USD · Bs. ${Number(usdRate).toFixed(4)}`,
        keywords: `bcv usd dolar ${usdRate}`,
      });
    }
    if (eurRate && Number(eurRate) > 0) {
      list.push({
        value: eurRate,
        label: `BCV/EURO · Bs. ${Number(eurRate).toFixed(4)}`,
        keywords: `bcv euro eur ${eurRate}`,
      });
    }
    return list;
  }, [usdRate, eurRate]);

  return (
    <SearchableSelect
      ariaLabel={ariaLabel}
      disabled={disabled || options.length === 0}
      onChange={onChange}
      options={options}
      placeholder={options.length === 0 ? "Cargando tasas BCV..." : placeholder}
      searchPlaceholder="Buscar tasa BCV/USD o BCV/EURO..."
      value={value}
    />
  );
}
