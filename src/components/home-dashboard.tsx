"use client";

import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CircleDollarSign,
  Receipt,
  RefreshCw,
  ShoppingBag,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

type DashboardPendingItem = {
  id: string;
  title: string;
  balanceUsd: string;
  dueDate: string | null;
  daysRemaining: number;
};

type DashboardPayload = {
  userName?: string;
  monthLabel: string;
  kpis: {
    monthlyRevenueUsd: string;
    revenueDeltaPct: number | null;
    averageTicketUsd: string;
    ticketDeltaPct: number | null;
    dailyOrdersCount: number;
    monthlyOrdersCount: number;
    monthlyNetProfitUsd: string;
    profitDeltaPct: number | null;
  };
  lowStockThreshold: number;
  expiringDaysAhead: number;
  lowStockProducts: {
    id: string;
    name: string;
    stock: string;
    unit: string;
    category: string | null;
  }[];
  topProducts: {
    name: string;
    unit: string;
    quantity: number;
    totalUsd: string;
  }[];
  expiringPayables: DashboardPendingItem[];
  expiringReceivables: DashboardPendingItem[];
  chart: {
    label: string;
    revenue: number;
    netProfit: number;
  }[];
};

function formatUsd(value: string | number) {
  const num = typeof value === "number" ? value : Number(value);
  return `$${new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0)}`;
}

function formatQty(value: string | number) {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return "0";
  return Number.isInteger(num) ? String(num) : num.toFixed(3).replace(/\.?0+$/, "");
}

function formatDueBadge(days: number) {
  if (days < 0) return { text: "Expirado", tone: "expired" as const };
  if (days === 0) return { text: "Vence hoy", tone: "today" as const };
  if (days === 1) return { text: "Vence mañana", tone: "soon" as const };
  return { text: `En ${days} días`, tone: "soon" as const };
}

function DeltaPill({ value, inverted = false }: { value: number | null; inverted?: boolean }) {
  if (value === null) return null;
  const positive = value >= 0;
  return (
    <span className={`home-delta-pill${positive ? " is-up" : " is-down"}${inverted ? " is-inverted" : ""}`}>
      {positive ? <TrendingUp aria-hidden="true" size={12} /> : <TrendingDown aria-hidden="true" size={12} />}
      <span>{`${positive ? "" : ""}${value.toFixed(2)}%`}</span>
    </span>
  );
}

export function HomeDashboard() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/dashboard", { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || "No se pudo cargar el inicio.");
        if (!controller.signal.aborted) {
          setError(null);
          setData(body as DashboardPayload);
        }
      })
      .catch((err) => {
        if (err instanceof Error && err.name === "AbortError") return;
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "Error al cargar el panel de inicio.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reload]);

  const maxChart = Math.max(
    1,
    ...(data?.chart.flatMap((c) => [Math.abs(c.revenue), Math.abs(c.netProfit)]) ?? []),
  );

  return (
    <section aria-labelledby="home-title" className="home-page">
      <header className="home-heading">
        <div>
          <h1 id="home-title">
            {data?.userName ? `¡Hola, ${data.userName.split(" ")[0]}!` : "¡Bienvenido!"}
          </h1>
          <p>
            Resumen general de tu actividad{data ? ` · ${data.monthLabel}` : ""}.
          </p>
        </div>
        <div className="home-heading-actions">
          <button
            aria-label="Actualizar inicio"
            className="financial-refresh"
            disabled={loading}
            onClick={() => {
              setLoading(true);
              setReload((n) => n + 1);
            }}
            title="Actualizar"
            type="button"
          >
            <RefreshCw aria-hidden="true" className={loading ? "financial-spin" : ""} size={16} />
          </button>
          <Link className="button-primary" href="/ventas">
            <ShoppingCart aria-hidden="true" size={16} />
            <span>Ir a Nueva venta</span>
          </Link>
        </div>
      </header>

      {error && (
        <div className="notice" role="alert">
          <AlertCircle aria-hidden="true" size={16} />
          <span>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="reports-loading">Cargando resumen del negocio…</div>
      ) : data ? (
        <>
          <div className="home-kpi-grid">
            <article className="home-kpi-card is-accent">
              <div className="home-kpi-label">
                <span>Facturación mensual</span>
                <CircleDollarSign aria-hidden="true" size={17} />
              </div>
              <strong className="home-kpi-value">{formatUsd(data.kpis.monthlyRevenueUsd)}</strong>
              <div className="home-kpi-footer">
                <DeltaPill inverted value={data.kpis.revenueDeltaPct} />
                <small>{data.kpis.monthlyOrdersCount} órdenes en el mes</small>
              </div>
            </article>

            <article className="home-kpi-card">
              <div className="home-kpi-label">
                <span>Ticket promedio de compra</span>
                <Receipt aria-hidden="true" size={17} />
              </div>
              <strong className="home-kpi-value">{formatUsd(data.kpis.averageTicketUsd)}</strong>
              <div className="home-kpi-footer">
                <DeltaPill value={data.kpis.ticketDeltaPct} />
                <small>vs mes anterior</small>
              </div>
            </article>

            <article className="home-kpi-card">
              <div className="home-kpi-label">
                <span>Órdenes diarias</span>
                <ShoppingBag aria-hidden="true" size={17} />
              </div>
              <strong className="home-kpi-value">{data.kpis.dailyOrdersCount}</strong>
              <div className="home-kpi-footer">
                <Link className="home-inline-link" href="/ventas/historial">
                  Ver registro <ArrowRight size={13} />
                </Link>
              </div>
            </article>

            <article className="home-kpi-card is-accent-soft">
              <div className="home-kpi-label">
                <span>Utilidad neta mensual</span>
                <TrendingUp aria-hidden="true" size={17} />
              </div>
              <strong className="home-kpi-value">{formatUsd(data.kpis.monthlyNetProfitUsd)}</strong>
              <div className="home-kpi-footer">
                <DeltaPill inverted value={data.kpis.profitDeltaPct} />
                <small>vs mes anterior</small>
              </div>
            </article>
          </div>

          <div className="home-panels-grid">
            <section className="home-panel" aria-labelledby="home-low-stock-title">
              <div className="home-panel-head">
                <h2 id="home-low-stock-title">
                  <AlertTriangle aria-hidden="true" size={16} /> Alerta de inventario bajo
                </h2>
                <Link className="home-inline-link" href="/inventario">
                  Ir a inventario
                </Link>
              </div>
              {data.lowStockProducts.length === 0 ? (
                <p className="home-panel-empty">
                  Todos los productos tienen existencia superior a {data.lowStockThreshold}.
                </p>
              ) : (
                <div className="home-low-stock-grid">
                  {data.lowStockProducts.map((item) => {
                    const out = Number(item.stock) <= 0;
                    return (
                      <div className={`home-stock-chip${out ? " is-out" : ""}`} key={item.id}>
                        <span title={item.name}>{item.name}</span>
                        <strong>
                          {formatQty(item.stock)} {item.unit}
                        </strong>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="home-panel" aria-labelledby="home-top-products-title">
              <div className="home-panel-head">
                <h2 id="home-top-products-title">Productos más vendidos</h2>
                <Link className="home-inline-link" href="/estadisticas">
                  Ver estadísticas
                </Link>
              </div>
              {data.topProducts.length === 0 ? (
                <p className="home-panel-empty">Aún no hay productos vendidos este mes.</p>
              ) : (
                <div className="home-top-products">
                  {data.topProducts.map((item, idx) => (
                    <article className="home-top-card" key={`${item.name}-${idx}`}>
                      <span className="home-top-rank">{idx + 1}.</span>
                      <div className="home-top-body">
                        <strong title={item.name}>{item.name}</strong>
                        <span className="home-top-amount">{formatUsd(item.totalUsd)}</span>
                        <small>
                          {formatQty(item.quantity)} {item.unit}
                        </small>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="home-panel" aria-labelledby="home-payables-title">
              <div className="home-panel-head">
                <h2 id="home-payables-title">Cuentas por pagar a expirar</h2>
                <Link className="home-inline-link" href="/cuentas-pendientes">
                  Ver todas
                </Link>
              </div>
              <p className="home-panel-caption">
                Vencidas o con vencimiento en los próximos {data.expiringDaysAhead} días.
              </p>
              {data.expiringPayables.length === 0 ? (
                <p className="home-panel-empty">No tienes cuentas por pagar próximas a vencer.</p>
              ) : (
                <div className="home-pending-list">
                  {data.expiringPayables.map((item) => {
                    const badge = formatDueBadge(item.daysRemaining);
                    return (
                      <Link className="home-pending-row" href="/cuentas-pendientes" key={item.id}>
                        <div>
                          <strong title={item.title}>{item.title}</strong>
                          <span>{formatUsd(item.balanceUsd)}</span>
                        </div>
                        <em className={`home-due-badge is-${badge.tone}`}>{badge.text}</em>
                      </Link>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="home-panel" aria-labelledby="home-receivables-title">
              <div className="home-panel-head">
                <h2 id="home-receivables-title">Cuentas por cobrar a expirar</h2>
                <Link className="home-inline-link" href="/cuentas-pendientes">
                  Ver todas
                </Link>
              </div>
              <p className="home-panel-caption">
                Vencidas o con vencimiento en los próximos {data.expiringDaysAhead} días.
              </p>
              {data.expiringReceivables.length === 0 ? (
                <p className="home-panel-empty">No tienes cuentas por cobrar próximas a vencer.</p>
              ) : (
                <div className="home-pending-list">
                  {data.expiringReceivables.map((item) => {
                    const badge = formatDueBadge(item.daysRemaining);
                    return (
                      <Link className="home-pending-row" href="/cuentas-pendientes" key={item.id}>
                        <div>
                          <strong title={item.title}>{item.title}</strong>
                          <span>{formatUsd(item.balanceUsd)}</span>
                        </div>
                        <em className={`home-due-badge is-${badge.tone}`}>{badge.text}</em>
                      </Link>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          <section className="home-panel" aria-labelledby="home-chart-title">
            <div className="home-panel-head">
              <div>
                <h2 id="home-chart-title">Utilidad vs Facturación</h2>
                <p className="home-panel-caption">Comparativa de los últimos 6 meses (USD).</p>
              </div>
              <div className="home-chart-meta">
                <span className="home-legend-item">
                  <i className="is-revenue" /> Facturación
                </span>
                <span className="home-legend-item">
                  <i className="is-profit" /> Utilidad neta
                </span>
                <Link className="home-inline-link" href="/resumen-financiero">
                  Ver detalles <ArrowRight size={13} />
                </Link>
              </div>
            </div>
            <div className="home-compare-chart">
              {data.chart.map((entry) => {
                const revH = entry.revenue > 0 ? Math.max(4, (entry.revenue / maxChart) * 100) : 2;
                const profH =
                  entry.netProfit !== 0 ? Math.max(4, (Math.abs(entry.netProfit) / maxChart) * 100) : 2;
                return (
                  <div
                    className="home-compare-col"
                    key={entry.label}
                    title={`${entry.label} · Facturación: ${formatUsd(entry.revenue)} · Utilidad: ${formatUsd(entry.netProfit)}`}
                  >
                    <div className="home-compare-bars">
                      <span className="home-bar is-revenue" style={{ height: `${revH}%` }} />
                      <span
                        className={`home-bar ${entry.netProfit < 0 ? "is-loss" : "is-profit"}`}
                        style={{ height: `${profH}%` }}
                      />
                    </div>
                    <small>{entry.label}</small>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      ) : null}
    </section>
  );
}
