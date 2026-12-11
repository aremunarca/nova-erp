"use client";

import {
  AlertCircle,
  Boxes,
  CalendarDays,
  CircleDollarSign,
  CreditCard,
  HandCoins,
  Landmark,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { SearchableSelect } from "@/components/searchable-select";

type MonthSummary = {
  label: string;
  revenue: string;
  productCosts: string;
  financialExpenses: string;
  grossProfit: string;
  netProfit: string;
};

type FinancialSummary = {
  month: MonthSummary;
  months: MonthSummary[];
  capital: {
    bankBalance: string;
    inventoryValue: string;
    receivables: string;
    payables: string;
    total: string;
  };
  exchangeRate: string | null;
  warnings: string[];
};

type Metric = {
  label: string;
  value: string;
  icon: typeof CircleDollarSign;
  tone: "positive" | "negative" | "neutral" | "highlight";
};

const MONTHS = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

function formatUsd(value: string | number) {
  const amount = typeof value === "number" ? value : Number(value);
  return `$${new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0)}`;
}

function formatDeduction(value: string) {
  const amount = Number(value);
  return amount > 0 ? `-${formatUsd(amount)}` : formatUsd(Math.abs(amount));
}

function responseError(payload: unknown) {
  if (
    typeof payload === "object" &&
    payload !== null &&
    "error" in payload &&
    typeof payload.error === "string"
  ) {
    return payload.error;
  }
  return "No se pudo cargar el resumen financiero.";
}

export function FinancialSummaryModule({
  currentMonth,
  currentYear,
}: {
  currentMonth: number;
  currentYear: number;
}) {
  const [month, setMonth] = useState(currentMonth);
  const [year, setYear] = useState(currentYear);
  const [data, setData] = useState<FinancialSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    fetch(`/api/financial-summary?month=${month}&year=${year}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload: unknown = await response.json();
        if (!response.ok) throw new Error(responseError(payload));
        setData(payload as FinancialSummary);
      })
      .catch((requestError: unknown) => {
        if (requestError instanceof Error && requestError.name === "AbortError") return;
        setError(
          requestError instanceof Error
            ? requestError.message
            : "No se pudo cargar el resumen financiero.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [month, year, refreshKey]);

  function changeMonth(value: number) {
    setMonth(value);
    setData(null);
    setLoading(true);
    setError(null);
  }

  function changeYear(value: number) {
    setYear(value);
    setData(null);
    setLoading(true);
    setError(null);
  }

  function refresh() {
    setLoading(true);
    setError(null);
    setRefreshKey((key) => key + 1);
  }

  const activeMonth = useMemo(
    () => (data ? data.months[month - 1] ?? data.month : null),
    [data, month],
  );

  const metrics = useMemo<Metric[]>(
    () =>
      activeMonth
        ? [
            { label: "Ingresos", value: activeMonth.revenue, icon: CircleDollarSign, tone: "positive" },
            { label: "Costo de productos", value: activeMonth.productCosts, icon: Boxes, tone: "negative" },
            {
              label: "Gastos financieros",
              value: activeMonth.financialExpenses,
              icon: CreditCard,
              tone: "negative",
            },
            { label: "Utilidad bruta", value: activeMonth.grossProfit, icon: TrendingUp, tone: "neutral" },
            { label: "Utilidad neta", value: activeMonth.netProfit, icon: TrendingDown, tone: "highlight" },
          ]
        : [],
    [activeMonth],
  );

  const maxProfit = Math.max(
    0,
    ...(data?.months.map((entry) => Math.abs(Number(entry.netProfit))) ?? []),
  );
  const assetTotal =
    Number(data?.capital.bankBalance ?? 0) +
    Number(data?.capital.inventoryValue ?? 0) +
    Number(data?.capital.receivables ?? 0);
  const bankShare =
    assetTotal > 0 ? (Number(data?.capital.bankBalance ?? 0) / assetTotal) * 100 : 0;
  const inventoryShare =
    assetTotal > 0 ? (Number(data?.capital.inventoryValue ?? 0) / assetTotal) * 100 : 0;

  return (
    <div className="financial-page">
      <header className="financial-heading">
        <div>
          <div className="financial-title">
            <CircleDollarSign aria-hidden="true" size={23} />
            <h1>Utilidad / Pérdida</h1>
          </div>
          <p>Resumen del desempeño y capital de tu negocio.</p>
        </div>
        <div className="financial-filters">
          <div className="financial-filters-field">
            <span>Mes</span>
            <SearchableSelect
              ariaLabel="Mes del resumen financiero"
              onChange={(val) => changeMonth(Number(val))}
              options={MONTHS.map((name, index) => ({
                value: String(index + 1),
                label: name,
              }))}
              searchPlaceholder="Buscar mes..."
              value={String(month)}
            />
          </div>
          <div className="financial-filters-field">
            <span>Año</span>
            <SearchableSelect
              ariaLabel="Año del resumen financiero"
              onChange={(val) => changeYear(Number(val))}
              options={Array.from({ length: 6 }, (_, index) => ({
                value: String(currentYear - index),
                label: String(currentYear - index),
              }))}
              searchPlaceholder="Buscar año..."
              value={String(year)}
            />
          </div>
          <button
            aria-label="Actualizar resumen financiero"
            className="financial-refresh"
            disabled={loading}
            onClick={refresh}
            title="Actualizar"
            type="button"
          >
            <RefreshCw aria-hidden="true" className={loading ? "financial-spin" : ""} size={16} />
          </button>
        </div>
      </header>

      {error && (
        <div className="financial-notice financial-notice-error" role="alert">
          <AlertCircle aria-hidden="true" size={17} />
          <span>{error}</span>
          <button onClick={refresh} type="button">
            Reintentar
          </button>
        </div>
      )}

      {data?.warnings.map((warning) => (
        <div className="financial-notice" key={warning} role="status">
          <AlertCircle aria-hidden="true" size={17} />
          <span>{warning}</span>
        </div>
      ))}

      <section aria-label={`Indicadores de ${MONTHS[month - 1]} ${year}`} className="financial-metrics">
        {loading && !data
          ? Array.from({ length: 5 }, (_, index) => (
              <div aria-hidden="true" className="financial-metric financial-metric-loading" key={index} />
            ))
          : metrics.map(({ label, value, icon: Icon, tone }) => (
              <article
                className={`financial-metric${tone === "highlight" ? " financial-metric-highlight" : ""}`}
                key={label}
              >
                <div className="financial-metric-label">
                  <span>{label}</span>
                  <Icon aria-hidden="true" size={15} />
                </div>
                <strong className={tone === "positive" ? "financial-positive" : tone === "negative" ? "financial-negative" : ""}>
                  {tone === "negative" ? formatDeduction(value) : formatUsd(value)}
                </strong>
                {tone === "negative" && <small>Del período seleccionado</small>}
              </article>
            ))}
      </section>

      <section aria-labelledby="financial-chart-title" className="financial-panel financial-chart-panel">
        <div className="financial-panel-heading">
          <div>
            <h2 id="financial-chart-title">Utilidad neta</h2>
            <p>Resultado mensual durante {year}</p>
          </div>
          <span className="financial-chart-legend">
            <i aria-hidden="true" />
            Utilidad neta
          </span>
        </div>

        {loading && !data ? (
          <div aria-label="Cargando gráfico" className="financial-chart-loading" role="status" />
        ) : data ? (
          <div className="financial-chart-scroll">
            <div aria-label={`Utilidad neta por mes del año ${year}`} className="financial-chart">
              <div aria-hidden="true" className="financial-chart-axis">
                <span>{formatUsd(maxProfit)}</span>
                <span>$0.00</span>
                <span>{maxProfit > 0 ? `-${formatUsd(maxProfit)}` : "$0.00"}</span>
              </div>
              <div className="financial-chart-months" role="list">
                {data.months.map((entry) => {
                  const amount = Number(entry.netProfit);
                  const barHeight = maxProfit > 0 ? Math.max(2, (Math.abs(amount) / maxProfit) * 40) : 0;
                  return (
                    <div
                      aria-label={`${entry.label}: ${formatUsd(entry.netProfit)}`}
                      className="financial-chart-month"
                      key={entry.label}
                      role="listitem"
                      title={`${entry.label}: ${formatUsd(entry.netProfit)}`}
                    >
                      <div className="financial-chart-plot">
                        <span
                          className={`financial-chart-bar${amount < 0 ? " is-negative" : ""}`}
                          style={{
                            height: `${barHeight}%`,
                            top: amount < 0 ? "50%" : `calc(50% - ${barHeight}%)`,
                          }}
                        />
                      </div>
                      <span className={month === data.months.indexOf(entry) + 1 ? "is-selected" : ""}>
                        {entry.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : null}
      </section>

      <section aria-labelledby="financial-capital-title" className="financial-capital">
        <div className="financial-section-title">
          <Landmark aria-hidden="true" size={18} />
          <h2 id="financial-capital-title">Capital actual</h2>
        </div>
        {loading && !data ? (
          <div aria-label="Cargando capital" className="financial-capital-loading" role="status" />
        ) : data ? (
          <div className="financial-capital-grid">
            <article className="financial-capital-total">
              <div className="financial-capital-total-label">
                <Landmark aria-hidden="true" size={19} />
                <span>Total de capital</span>
              </div>
              <strong>{formatUsd(data.capital.total)}</strong>
              <small>Activos menos cuentas por pagar</small>
            </article>

            <div className="financial-capital-stats">
              <article>
                <span><Boxes aria-hidden="true" size={14} /> Valor de inventario</span>
                <strong>{formatUsd(data.capital.inventoryValue)}</strong>
              </article>
              <article>
                <span><CreditCard aria-hidden="true" size={14} /> Cuentas bancarias</span>
                <strong>{formatUsd(data.capital.bankBalance)}</strong>
              </article>
              <article>
                <span><HandCoins aria-hidden="true" size={14} /> Cuentas por cobrar</span>
                <strong>{formatUsd(data.capital.receivables)}</strong>
              </article>
              <article>
                <span><TrendingDown aria-hidden="true" size={14} /> Cuentas por pagar</span>
                <strong className="financial-negative">{formatDeduction(data.capital.payables)}</strong>
              </article>
            </div>

            <article className="financial-assets-card">
              <h3>Composición de activos</h3>
              <div
                aria-label={`Activos: ${formatUsd(data.capital.bankBalance)} en bancos, ${formatUsd(data.capital.inventoryValue)} en inventario y ${formatUsd(data.capital.receivables)} por cobrar`}
                className="financial-assets-donut"
                role="img"
                style={{
                  background:
                    assetTotal > 0
                      ? `conic-gradient(var(--purple) 0% ${bankShare}%, #e83da8 ${bankShare}% ${bankShare + inventoryShare}%, #dcd5e8 ${bankShare + inventoryShare}% 100%)`
                      : "#eeedf2",
                }}
              />
              <div className="financial-assets-legend">
                <span><i className="financial-legend-bank" /> Bancos</span>
                <span><i className="financial-legend-inventory" /> Inventario</span>
                <span><i className="financial-legend-receivables" /> Por cobrar</span>
              </div>
            </article>
          </div>
        ) : null}
      </section>

      {data && (
        <p className="financial-footnote">
          <CalendarDays aria-hidden="true" size={13} />
          Los costos se calculan con el costo registrado al vender; los gastos financieros corresponden a comisiones bancarias.
          {data.exchangeRate && <span>Tasa BCV actual: Bs {Number(data.exchangeRate).toLocaleString("es-VE")} por USD.</span>}
        </p>
      )}
    </div>
  );
}
