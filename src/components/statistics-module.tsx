"use client";

import {
  AlertCircle,
  Boxes,
  CalendarDays,
  ChartNoAxesCombined,
  CircleDollarSign,
  CreditCard,
  Package,
  RefreshCw,
  Search,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { SearchableSelect } from "@/components/searchable-select";

type StatisticsTab = "general" | "sales" | "inventory" | "finance";
type TrendKey =
  | "revenueUsd"
  | "productCostsUsd"
  | "grossProfitUsd"
  | "financialExpensesUsd"
  | "netProfitUsd";

type ProductStat = {
  id: string;
  name: string;
  sku: string | null;
  category: string;
  type: string;
  stock: string;
  unitsSold: string;
  unitsPerDay: string;
  daysRemaining: string | null;
  revenueUsd: string;
  productCostsUsd: string;
  profitUsd: string;
  marginPct: string;
};

type StatisticsResponse = {
  summary: {
    orders: number;
    revenueUsd: string;
    averageTicketUsd: string;
    averageProfitMarginPct: string;
    productCostsUsd: string;
    grossProfitUsd: string;
    financialExpensesUsd: string;
    netProfitUsd: string;
    paidUsd: string;
    pendingUsd: string;
    changes: {
      ordersPct: string | null;
      revenuePct: string | null;
      averageTicketPct: string | null;
      marginPoints: string;
    };
  };
  trend: {
    label: string;
    revenueUsd: string;
    productCostsUsd: string;
    grossProfitUsd: string;
    financialExpensesUsd: string;
    netProfitUsd: string;
    orders: number;
  }[];
  categories: { name: string; unitsSold: string; revenueUsd: string }[];
  products: ProductStat[];
  bestProducts: ProductStat[];
  leastProducts: ProductStat[];
  lowStockProducts: ProductStat[];
  inventory: {
    valueUsd: string;
    trackedProducts: number;
    noStock: number;
    lowStock: number;
    soldUnits: string;
  };
  paymentMethods: {
    method: "CASH" | "CARD" | "TRANSFER";
    label: string;
    amountUsd: string;
    payments: number;
  }[];
  paymentStatus: { paidUsd: string; pendingUsd: string };
  payables: { number: number; subject: string; balanceUsd: string; dueDate: string | null }[];
  warnings: string[];
};

type ChartSeries = { key: TrendKey; label: string; color: string };
type MetricCardProps = {
  label: string;
  value: string;
  icon: LucideIcon;
  trend?: number[];
  change?: string | null;
  changeUnit?: string;
};

const TABS: { id: StatisticsTab; label: string }[] = [
  { id: "general", label: "General" },
  { id: "sales", label: "Ventas" },
  { id: "inventory", label: "Inventario" },
  { id: "finance", label: "Finanzas" },
];

const PRODUCT_TYPES: Record<string, string> = {
  GOODS: "Producto",
  RAW_MATERIAL: "Materia prima",
  RECIPE: "Receta",
  SERVICE: "Servicio",
};

const FINANCIAL_SERIES: ChartSeries[] = [
  { key: "revenueUsd", label: "Facturación", color: "#7022ec" },
  { key: "productCostsUsd", label: "Costo de productos", color: "#e83da8" },
  { key: "netProfitUsd", label: "Utilidad neta", color: "#49a97a" },
];

function formatUsd(value: string | number) {
  const amount = typeof value === "number" ? value : Number(value);
  return `$${new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0)}`;
}

function formatNumber(value: string | number, maximumFractionDigits = 2) {
  const amount = typeof value === "number" ? value : Number(value);
  return new Intl.NumberFormat("es-VE", {
    maximumFractionDigits,
    minimumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("es-VE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00.000Z`));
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
  return "No se pudieron cargar las estadísticas.";
}

function Sparkline({ values, positive = false }: { values: number[]; positive?: boolean }) {
  if (values.length < 2) return <span aria-hidden="true" className="stats-sparkline-empty" />;

  const minimum = Math.min(...values);
  const maximum = Math.max(...values);
  const range = maximum - minimum || 1;
  const points = values.map((value, index) => {
    const x = 2 + (index / (values.length - 1)) * 116;
    const y = 31 - ((value - minimum) / range) * 26;
    return `${x},${y}`;
  });

  return (
    <svg aria-hidden="true" className={`stats-sparkline${positive ? " is-positive" : ""}`} viewBox="0 0 120 34">
      <polyline fill="none" points={points.join(" ")} />
    </svg>
  );
}

function MetricCard({
  label,
  value,
  icon: Icon,
  trend = [],
  change,
  changeUnit = "%",
}: MetricCardProps) {
  const changeValue = change === undefined || change === null ? null : Number(change);
  const positive = changeValue !== null && changeValue >= 0;

  return (
    <article className="stats-metric-card">
      <div className="stats-metric-content">
        <div className="stats-metric-label">
          <span>{label}</span>
          <Icon aria-hidden="true" size={15} />
        </div>
        <strong>{value}</strong>
        {change !== undefined && (
          <span className={`stats-metric-change${positive ? " is-positive" : " is-negative"}`}>
            {changeValue === null
              ? "Nuevo · sin rango anterior"
              : `${positive ? "+" : ""}${formatNumber(changeValue)}${changeUnit} vs rango anterior`}
          </span>
        )}
      </div>
      {trend.length > 1 && <Sparkline positive={positive} values={trend} />}
    </article>
  );
}

function CategoryChart({ categories }: { categories: StatisticsResponse["categories"] }) {
  const maximum = Math.max(0, ...categories.map((category) => Number(category.unitsSold)));

  return (
    <section aria-labelledby="stats-category-title" className="stats-panel">
      <div className="stats-panel-heading">
        <div>
          <h2 id="stats-category-title">Categorías más vendidas</h2>
          <p>Unidades vendidas en el período seleccionado</p>
        </div>
      </div>
      {categories.length ? (
        <div className="stats-category-chart" role="list">
          {categories.slice(0, 10).map((category) => {
            const units = Number(category.unitsSold);
            const height = maximum > 0 ? Math.max(3, (units / maximum) * 100) : 0;
            return (
              <div
                aria-label={`${category.name}: ${formatNumber(category.unitsSold)} unidades`}
                className="stats-category-item"
                key={category.name}
                role="listitem"
              >
                <strong>{formatNumber(category.unitsSold)}</strong>
                <div className="stats-category-bar-track">
                  <span style={{ height: `${height}%` }} />
                </div>
                <span className="stats-category-name" title={category.name}>{category.name}</span>
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyState>Sin ventas en este período.</EmptyState>
      )}
    </section>
  );
}

function TrendChart({
  title,
  description,
  trend,
  series,
}: {
  title: string;
  description: string;
  trend: StatisticsResponse["trend"];
  series: ChartSeries[];
}) {
  const allValues = trend.flatMap((point) =>
    series.map((entry) => Number(point[entry.key])),
  );
  const minimum = Math.min(0, ...allValues);
  const maximum = Math.max(0, ...allValues);
  const range = maximum - minimum || 1;
  const pointX = (index: number) =>
    trend.length <= 1 ? 300 : 24 + (index / (trend.length - 1)) * 552;
  const pointY = (value: number) => 176 - ((value - minimum) / range) * 148;
  const visibleLabels = trend.filter((_, index) => {
    const every = Math.max(1, Math.ceil(trend.length / 8));
    return index % every === 0 || index === trend.length - 1;
  });

  return (
    <section aria-labelledby="stats-trend-title" className="stats-panel">
      <div className="stats-panel-heading">
        <div>
          <h2 id="stats-trend-title">{title}</h2>
          <p>{description}</p>
        </div>
        <div className="stats-chart-legend">
          {series.map((entry) => (
            <span key={entry.key}><i style={{ backgroundColor: entry.color }} />{entry.label}</span>
          ))}
        </div>
      </div>
      {trend.length ? (
        <div className="stats-trend-scroll">
          <svg
            aria-label={`${title}: ${series.map((entry) => entry.label).join(", ")}`}
            className="stats-trend-svg"
            role="img"
            viewBox="0 0 600 205"
          >
            {[28, 77, 126, 176].map((y) => (
              <line className="stats-chart-grid-line" key={y} x1="20" x2="580" y1={y} y2={y} />
            ))}
            {series.map((entry) => {
              const points = trend
                .map((point, index) => `${pointX(index)},${pointY(Number(point[entry.key]))}`)
                .join(" ");
              return (
                <g key={entry.key}>
                  <polyline
                    fill="none"
                    points={points}
                    stroke={entry.color}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2.5"
                  />
                  {trend.map((point, index) => (
                    <circle
                      cx={pointX(index)}
                      cy={pointY(Number(point[entry.key]))}
                      fill={entry.color}
                      key={`${entry.key}-${point.label}`}
                      r="3"
                    />
                  ))}
                </g>
              );
            })}
          </svg>
          <div className="stats-trend-labels">
            {visibleLabels.map((point) => (
              <span key={point.label}>{point.label}</span>
            ))}
          </div>
        </div>
      ) : (
        <EmptyState>Sin movimientos en este período.</EmptyState>
      )}
    </section>
  );
}

function PaymentStatus({ data }: { data: StatisticsResponse["paymentStatus"] }) {
  const paid = Number(data.paidUsd);
  const pending = Number(data.pendingUsd);
  const total = paid + pending;
  const paidShare = total > 0 ? (paid / total) * 100 : 0;

  return (
    <section aria-labelledby="stats-payment-status-title" className="stats-panel stats-payment-status">
      <div className="stats-panel-heading">
        <div>
          <h2 id="stats-payment-status-title">Facturación por estado</h2>
          <p>Pagada vs. por cobrar</p>
        </div>
      </div>
      <div className="stats-donut-layout">
        <div
          aria-label={`Pagada ${formatUsd(data.paidUsd)}; por cobrar ${formatUsd(data.pendingUsd)}`}
          className="stats-donut"
          role="img"
          style={{
            background: total
              ? `conic-gradient(var(--purple) 0% ${paidShare}%, #53b687 ${paidShare}% 100%)`
              : "#eeedf2",
          }}
        />
        <div className="stats-donut-legend">
          <span><i className="is-purple" /> Pagada <strong>{formatUsd(data.paidUsd)}</strong></span>
          <span><i className="is-green" /> Por cobrar <strong>{formatUsd(data.pendingUsd)}</strong></span>
        </div>
      </div>
    </section>
  );
}

function ProductTable({
  products,
  inventory = false,
  emptyText = "No hay productos para mostrar.",
}: {
  products: ProductStat[];
  inventory?: boolean;
  emptyText?: string;
}) {
  if (!products.length) return <EmptyState>{emptyText}</EmptyState>;

  return (
    <div className="stats-table-scroll">
      <table className="stats-table">
        <thead>
          <tr>
            <th>Producto</th>
            <th>Tipo</th>
            {inventory && <th>Existencia</th>}
            <th>Unidades vendidas</th>
            <th>Facturación</th>
            <th>Utilidad</th>
            <th>Margen</th>
            {inventory && <th>Días restantes</th>}
          </tr>
        </thead>
        <tbody>
          {products.map((product) => (
            <tr key={product.id}>
              <td>
                <strong>{product.name}</strong>
                {product.sku && <small>{product.sku}</small>}
              </td>
              <td>{PRODUCT_TYPES[product.type] ?? product.type}</td>
              {inventory && <td>{formatNumber(product.stock)}</td>}
              <td>{formatNumber(product.unitsSold)}</td>
              <td>{formatUsd(product.revenueUsd)}</td>
              <td>{formatUsd(product.profitUsd)}</td>
              <td>{formatNumber(product.marginPct)}%</td>
              {inventory && (
                <td>
                  {Number(product.stock) <= 0
                    ? <span className="stats-stock-critical">Sin stock</span>
                    : product.daysRemaining === null
                      ? "Sin ventas"
                      : `${formatNumber(product.daysRemaining)} días`}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EmptyState({ children }: { children: React.ReactNode }) {
  return <div className="stats-empty">{children}</div>;
}

export function StatisticsModule({
  initialFrom,
  initialTo,
}: {
  initialFrom: string;
  initialTo: string;
}) {
  const [tab, setTab] = useState<StatisticsTab>("general");
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const [appliedRange, setAppliedRange] = useState({ from: initialFrom, to: initialTo });
  const [data, setData] = useState<StatisticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [selectedProductId, setSelectedProductId] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch(
      `/api/statistics?from=${encodeURIComponent(appliedRange.from)}&to=${encodeURIComponent(appliedRange.to)}`,
      { cache: "no-store", signal: controller.signal },
    )
      .then(async (response) => {
        const payload: unknown = await response.json();
        if (!response.ok) throw new Error(responseError(payload));
        setData(payload as StatisticsResponse);
      })
      .catch((requestError: unknown) => {
        if (requestError instanceof Error && requestError.name === "AbortError") return;
        setError(
          requestError instanceof Error
            ? requestError.message
            : "No se pudieron cargar las estadísticas.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [appliedRange, refreshKey]);

  const trendByMetric = useMemo(
    () => ({
      revenue: data?.trend.map((point) => Number(point.revenueUsd)) ?? [],
      orders: data?.trend.map((point) => point.orders) ?? [],
      margin: data?.trend.map((point) => {
        const revenue = Number(point.revenueUsd);
        return revenue ? (Number(point.grossProfitUsd) / revenue) * 100 : 0;
      }) ?? [],
      averageTicket: data?.trend.map((point) =>
        point.orders ? Number(point.revenueUsd) / point.orders : 0,
      ) ?? [],
    }),
    [data],
  );

  const selectedProduct = data?.products.find((product) => product.id === selectedProductId);
  const financialMetrics = data
    ? [
        { label: "Ingresos", value: data.summary.revenueUsd, icon: CircleDollarSign },
        { label: "Costo de productos", value: data.summary.productCostsUsd, icon: Boxes },
        { label: "Gastos financieros", value: data.summary.financialExpensesUsd, icon: CreditCard },
        { label: "Utilidad bruta", value: data.summary.grossProfitUsd, icon: TrendingUp },
        { label: "Utilidad neta", value: data.summary.netProfitUsd, icon: TrendingDown },
      ]
    : [];
  const productUnits = data?.inventory.soldUnits ?? "0";
  const productCount = data?.inventory.trackedProducts ?? 0;

  function applyDateRange() {
    if (!from || !to || from > to) {
      setFilterError("La fecha inicial debe ser anterior o igual a la fecha final.");
      return;
    }

    setFilterError(null);
    setData(null);
    setError(null);
    setLoading(true);
    setAppliedRange({ from, to });
  }

  function refresh() {
    setData(null);
    setError(null);
    setLoading(true);
    setRefreshKey((key) => key + 1);
  }

  return (
    <div className="statistics-page">
      <header className="statistics-heading">
        <div className="statistics-heading-title">
          <ChartNoAxesCombined aria-hidden="true" size={21} />
          <h1>Estadísticas</h1>
        </div>
        <div className="statistics-date-filters">
          <label>
            <span>Desde</span>
            <input
              aria-label="Fecha inicial"
              max={to || undefined}
              onChange={(event) => setFrom(event.target.value)}
              type="date"
              value={from}
            />
          </label>
          <label>
            <span>Hasta</span>
            <input
              aria-label="Fecha final"
              min={from || undefined}
              onChange={(event) => setTo(event.target.value)}
              type="date"
              value={to}
            />
          </label>
          <button className="button-primary statistics-apply" onClick={applyDateRange} type="button">
            Aplicar
          </button>
          <button
            aria-label="Actualizar estadísticas"
            className="statistics-refresh"
            disabled={loading}
            onClick={refresh}
            title="Actualizar"
            type="button"
          >
            <RefreshCw aria-hidden="true" className={loading ? "financial-spin" : ""} size={16} />
          </button>
        </div>
      </header>

      <nav aria-label="Secciones de estadísticas" className="statistics-tabs" role="tablist">
        {TABS.map(({ id, label }) => (
          <button
            aria-controls={`statistics-panel-${id}`}
            aria-selected={tab === id}
            className={tab === id ? "is-active" : ""}
            id={`statistics-tab-${id}`}
            key={id}
            onClick={() => setTab(id)}
            role="tab"
            type="button"
          >
            {label}
          </button>
        ))}
      </nav>

      <div aria-live="polite" className="statistics-period">
        <CalendarDays aria-hidden="true" size={14} />
        {formatDate(appliedRange.from)} – {formatDate(appliedRange.to)}
        <span>Comparado con el rango anterior de igual duración</span>
      </div>

      {filterError && <p className="statistics-filter-error" role="alert">{filterError}</p>}
      {error && (
        <div className="statistics-notice" role="alert">
          <AlertCircle aria-hidden="true" size={17} />
          <span>{error}</span>
          <button onClick={refresh} type="button">Reintentar</button>
        </div>
      )}
      {data?.warnings.map((warning) => (
        <div className="statistics-notice is-warning" key={warning} role="status">
          <AlertCircle aria-hidden="true" size={17} />
          <span>{warning}</span>
        </div>
      ))}

      {loading && !data ? (
        <div aria-label="Cargando estadísticas" className="statistics-loading" role="status">
          <span />
          <span />
          <span />
        </div>
      ) : data ? (
        <section
          aria-labelledby={`statistics-tab-${tab}`}
          className="statistics-panel-content"
          id={`statistics-panel-${tab}`}
          role="tabpanel"
        >
          {tab === "general" && (
            <>
              <div className="statistics-metric-grid statistics-metric-grid-three">
                <MetricCard
                  change={data.summary.changes.ordersPct}
                  icon={ShoppingCart}
                  label="Órdenes totales"
                  trend={trendByMetric.orders}
                  value={formatNumber(data.summary.orders, 0)}
                />
                <MetricCard
                  change={data.summary.changes.revenuePct}
                  icon={CircleDollarSign}
                  label="Facturación"
                  trend={trendByMetric.revenue}
                  value={formatUsd(data.summary.revenueUsd)}
                />
                <MetricCard
                  change={data.summary.changes.marginPoints}
                  changeUnit=" pp"
                  icon={TrendingUp}
                  label="Utilidad promedio"
                  trend={trendByMetric.margin}
                  value={`${formatNumber(data.summary.averageProfitMarginPct)}%`}
                />
              </div>
              <CategoryChart categories={data.categories} />
              <TrendChart
                description="Facturación, costo de productos y utilidad neta"
                series={FINANCIAL_SERIES}
                title="Evolución del período"
                trend={data.trend}
              />
              <section aria-labelledby="statistics-product-search-title" className="stats-panel">
                <div className="stats-panel-heading">
                  <div>
                    <h2 id="statistics-product-search-title">Buscador de producto</h2>
                    <p>Consulta el rendimiento de un producto dentro del período.</p>
                  </div>
                </div>
                <div className="statistics-product-select">
                  <Search aria-hidden="true" size={16} />
                  <SearchableSelect
                    ariaLabel="Seleccionar producto para consultar"
                    onChange={setSelectedProductId}
                    options={[
                      { value: "", label: "Selecciona un producto" },
                      ...data.products.map((product) => ({
                        value: product.id,
                        label: `${product.name}${product.sku ? ` · ${product.sku}` : ""}`,
                      })),
                    ]}
                    searchPlaceholder="Buscar producto o SKU..."
                    value={selectedProductId}
                  />
                </div>
                <div className="statistics-product-kpis">
                  <article><span>Monto facturado</span><strong>{formatUsd(selectedProduct?.revenueUsd ?? "0")}</strong></article>
                  <article><span>Unidades vendidas</span><strong>{formatNumber(selectedProduct?.unitsSold ?? "0")}</strong></article>
                  <article><span>Utilidad</span><strong>{formatUsd(selectedProduct?.profitUsd ?? "0")}</strong></article>
                  <article><span>Margen</span><strong>{formatNumber(selectedProduct?.marginPct ?? "0")}%</strong></article>
                </div>
              </section>
              <div className="statistics-two-column">
                <PaymentStatus data={data.paymentStatus} />
                <TrendChart
                  description="Cantidad de órdenes por fecha"
                  series={[{ key: "revenueUsd", label: "Órdenes", color: "#7022ec" }]}
                  title="Evolución de órdenes"
                  trend={data.trend.map((point) => ({ ...point, revenueUsd: String(point.orders) }))}
                />
              </div>
            </>
          )}

          {tab === "sales" && (
            <>
              <div className="statistics-metric-grid statistics-metric-grid-three">
                <MetricCard
                  change={data.summary.changes.averageTicketPct}
                  icon={CircleDollarSign}
                  label="Monto promedio"
                  trend={trendByMetric.averageTicket}
                  value={formatUsd(data.summary.averageTicketUsd)}
                />
                <MetricCard
                  change={data.summary.changes.ordersPct}
                  icon={ShoppingCart}
                  label="Órdenes totales"
                  trend={trendByMetric.orders}
                  value={formatNumber(data.summary.orders, 0)}
                />
                <MetricCard
                  change={data.summary.changes.revenuePct}
                  icon={TrendingUp}
                  label="Facturación"
                  trend={trendByMetric.revenue}
                  value={formatUsd(data.summary.revenueUsd)}
                />
              </div>
              <div className="statistics-two-column">
                <ProductListPanel title="Productos más vendidos" products={data.bestProducts} />
                <ProductListPanel title="Productos menos vendidos" products={data.leastProducts} />
              </div>
              <CategoryChart categories={data.categories} />
              <TrendChart
                description="Facturación y órdenes durante el rango seleccionado"
                series={[
                  { key: "revenueUsd", label: "Facturación", color: "#7022ec" },
                  { key: "productCostsUsd", label: "Costo de productos", color: "#e83da8" },
                ]}
                title="Ventas por período"
                trend={data.trend}
              />
            </>
          )}

          {tab === "inventory" && (
            <>
              <div className="statistics-metric-grid statistics-metric-grid-four">
                <MetricCard icon={Boxes} label="Valor del inventario" value={formatUsd(data.inventory.valueUsd)} />
                <MetricCard icon={Package} label="Productos activos" value={formatNumber(productCount, 0)} />
                <MetricCard icon={ShoppingCart} label="Unidades vendidas" value={formatNumber(productUnits)} />
                <MetricCard icon={AlertCircle} label="Sin stock" value={formatNumber(data.inventory.noStock, 0)} />
              </div>
              <section aria-labelledby="statistics-low-stock-title" className="stats-panel">
                <div className="stats-panel-heading">
                  <div>
                    <h2 id="statistics-low-stock-title">Productos próximos a agotarse</h2>
                    <p>Proyección basada en el ritmo de ventas del período seleccionado</p>
                  </div>
                  <span className="statistics-stock-count">
                    {data.inventory.noStock} sin stock · {data.inventory.lowStock} por reponer
                  </span>
                </div>
                <ProductTable
                  emptyText="No hay productos próximos a agotarse."
                  inventory
                  products={data.lowStockProducts}
                />
              </section>
              <section aria-labelledby="statistics-best-inventory-title" className="stats-panel">
                <div className="stats-panel-heading">
                  <div>
                    <h2 id="statistics-best-inventory-title">Productos más vendidos</h2>
                    <p>Desempeño de ventas e inventario durante el período</p>
                  </div>
                </div>
                <ProductTable inventory products={data.bestProducts} />
              </section>
            </>
          )}

          {tab === "finance" && (
            <>
              <div className="statistics-metric-grid statistics-metric-grid-five">
                {financialMetrics.map(({ label, value, icon: Icon }) => (
                  <MetricCard icon={Icon} key={label} label={label} value={formatUsd(value)} />
                ))}
              </div>
              <TrendChart
                description="Facturación, costos y utilidad neta"
                series={FINANCIAL_SERIES}
                title="Evolución del período"
                trend={data.trend}
              />
              <div className="statistics-two-column">
                <PaymentMethodPanel methods={data.paymentMethods} />
                <PaymentStatus data={data.paymentStatus} />
              </div>
              <section aria-labelledby="statistics-payables-title" className="stats-panel">
                <div className="stats-panel-heading">
                  <div>
                    <h2 id="statistics-payables-title">Cuentas pendientes por pagar</h2>
                    <p>Obligaciones vigentes registradas en el sistema</p>
                  </div>
                  <Wallet aria-hidden="true" size={17} />
                </div>
                {data.payables.length ? (
                  <div className="statistics-payables">
                    {data.payables.map((account) => (
                      <article key={account.number}>
                        <div>
                          <strong>{account.subject}</strong>
                          <span>
                            #{account.number}
                            {account.dueDate ? ` · Vence ${formatDate(account.dueDate)}` : " · Sin vencimiento"}
                          </span>
                        </div>
                        <strong>{formatUsd(account.balanceUsd)}</strong>
                      </article>
                    ))}
                  </div>
                ) : (
                  <EmptyState>No hay cuentas pendientes por pagar.</EmptyState>
                )}
              </section>
              <p className="statistics-footnote">
                <CreditCard aria-hidden="true" size={13} />
                Los gastos financieros corresponden a comisiones bancarias registradas. El sistema aún no categoriza gastos generales.
              </p>
            </>
          )}
        </section>
      ) : null}
    </div>
  );
}

function ProductListPanel({ title, products }: { title: string; products: ProductStat[] }) {
  return (
    <section aria-label={title} className="stats-panel">
      <div className="stats-panel-heading">
        <div>
          <h2>{title}</h2>
          <p>Unidades vendidas en el rango</p>
        </div>
      </div>
      {products.length ? (
        <ol className="statistics-product-rank">
          {products.slice(0, 6).map((product, index) => (
            <li key={product.id}>
              <span className="statistics-product-rank-number">{index + 1}</span>
              <div>
                <strong>{product.name}</strong>
                <small>{product.category} · {PRODUCT_TYPES[product.type] ?? product.type}</small>
              </div>
              <b>{formatNumber(product.unitsSold)} uds.</b>
            </li>
          ))}
        </ol>
      ) : (
        <EmptyState>Sin productos vendidos en este período.</EmptyState>
      )}
    </section>
  );
}

function PaymentMethodPanel({ methods }: { methods: StatisticsResponse["paymentMethods"] }) {
  const maximum = Math.max(0, ...methods.map((method) => Number(method.amountUsd)));

  return (
    <section aria-labelledby="statistics-payment-method-title" className="stats-panel">
      <div className="stats-panel-heading">
        <div>
          <h2 id="statistics-payment-method-title">Top métodos de pago</h2>
          <p>Distribución de los pagos registrados</p>
        </div>
      </div>
      {methods.length ? (
        <div className="statistics-payment-methods">
          {methods.map((method) => (
            <div className="statistics-payment-method" key={method.method}>
              <span>{method.label}</span>
              <div><i style={{ width: `${maximum ? (Number(method.amountUsd) / maximum) * 100 : 0}%` }} /></div>
              <strong>{formatUsd(method.amountUsd)}</strong>
              <small>{method.payments} pagos</small>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState>Sin pagos registrados en este período.</EmptyState>
      )}
    </section>
  );
}
