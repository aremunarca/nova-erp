"use client";

import {
  AlertCircle,
  ArrowDownToLine,
  Boxes,
  CircleDollarSign,
  CreditCard,
  FileSpreadsheet,
  RefreshCw,
  ShoppingCart,
  TrendingDown,
} from "lucide-react";
import { useEffect, useState } from "react";

type ReportTab = "orders" | "accounts" | "payment-methods" | "inventory";

type AccountReportItem = {
  id: string;
  name: string;
  bankName: string;
  currency: "USD" | "VES";
  inflowsNative: string;
  outflowsNative: string;
  differenceNative: string;
  inflowsUsd: string;
  outflowsUsd: string;
  differenceUsd: string;
  balance: string;
};

type OrderReportItem = {
  id: string;
  number: number;
  customerName: string;
  channel: string;
  paymentCondition: "CASH" | "CREDIT";
  paymentMethods: string;
  itemsCount: number;
  costUsd: string;
  totalUsd: string;
  collectedUsd: string;
  totalBs: string;
  createdAt: string;
};

type PaymentMethodReportItem = {
  method: string;
  label: string;
  currency: "USD" | "VES";
  count: number;
  inflowsNative: string;
  outflowsNative: string;
  netNative: string;
  inflowsUsd: string;
  outflowsUsd: string;
  netUsd: string;
};

type InventoryReportItem = {
  id: string;
  sku: string | null;
  name: string;
  category: string | null;
  type: string;
  unit: string;
  inflows: string;
  outflows: string;
  difference: string;
  stock: string;
  costUsd: string;
  priceUsd: string;
  totalCostUsd: string;
  totalRetailUsd: string;
};

type ReportsPayload = {
  from: string;
  to: string;
  exchangeRate: string | null;
  accounts: {
    items: AccountReportItem[];
    totals: {
      inflowsUsd: string;
      outflowsUsd: string;
      differenceUsd: string;
    };
  };
  orders: {
    items: OrderReportItem[];
    summary: {
      count: number;
      totalUsd: string;
      totalCostUsd: string;
      financialExpensesUsd: string;
      grossProfitUsd: string;
      netProfitUsd: string;
      totalBs: string;
      cashUsd: string;
      creditUsd: string;
    };
  };
  paymentMethods: {
    items: PaymentMethodReportItem[];
    totals: {
      inflowsUsd: string;
      outflowsUsd: string;
      netUsd: string;
    };
  };
  inventory: {
    items: InventoryReportItem[];
    summary: {
      totalProducts: number;
      lowStockCount: number;
      outOfStockCount: number;
      totalCostUsd: string;
      totalRetailUsd: string;
    };
  };
};

const TAB_META: { id: ReportTab; label: string; title: string }[] = [
  { id: "orders", label: "Pedidos", title: "Reporte de pedidos" },
  { id: "accounts", label: "Cuentas", title: "Reporte de cuentas" },
  { id: "payment-methods", label: "Métodos de pago", title: "Reporte por métodos de pago" },
  { id: "inventory", label: "Inventario", title: "Reporte de inventario" },
];

function formatUsd(value: string | number) {
  const num = typeof value === "number" ? value : Number(value);
  return `$${new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0)}`;
}

function formatDeduction(value: string | number) {
  const num = typeof value === "number" ? value : Number(value);
  return num > 0 ? `-${formatUsd(num)}` : formatUsd(Math.abs(num));
}

function formatBs(value: string | number) {
  const num = typeof value === "number" ? value : Number(value);
  return `${new Intl.NumberFormat("es-VE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0)} Bs.`;
}

function formatDateTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("es-VE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatQty(value: string | number, unit: string) {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return `0 ${unit}`;
  const formatted = Number.isInteger(num) ? String(num) : num.toFixed(3).replace(/\.?0+$/, "");
  return `${formatted} ${unit}`;
}

function downloadCsv(filename: string, rows: (string | number)[][]) {
  const csv = `\uFEFF${rows
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(";"))
    .join("\r\n")}`;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function ReportsModule({
  defaultFrom,
  defaultTo,
}: {
  defaultFrom: string;
  defaultTo: string;
}) {
  const [tab, setTab] = useState<ReportTab>("orders");
  const [draftFrom, setDraftFrom] = useState(defaultFrom);
  const [draftTo, setDraftTo] = useState(defaultTo);
  const [queryRange, setQueryRange] = useState({ from: defaultFrom, to: defaultTo, nonce: 0 });
  const [data, setData] = useState<ReportsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ from: queryRange.from, to: queryRange.to });

    fetch(`/api/reports?${params}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || "No se pudo cargar el reporte.");
        if (!controller.signal.aborted) {
          setError(null);
          setData(body as ReportsPayload);
        }
      })
      .catch((err) => {
        if (err instanceof Error && err.name === "AbortError") return;
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "Error al cargar el reporte.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [queryRange]);

  function generateReport() {
    setLoading(true);
    setError(null);
    setQueryRange((prev) => ({
      from: draftFrom,
      to: draftTo,
      nonce: prev.nonce + 1,
    }));
  }

  function handleDownloadTab() {
    if (!data) return;

    if (tab === "orders") {
      downloadCsv(`reporte-pedidos-${queryRange.from}.csv`, [
        ["Orden", "Cliente", "Canal de pedido", "Fecha", "Métodos de pago", "Costo de pedido", "Facturación", "Total cobrado"],
        ...data.orders.items.map((o) => [
          `#${String(o.number).padStart(6, "0")}`,
          o.customerName,
          o.channel,
          formatDateTime(o.createdAt),
          o.paymentMethods,
          o.costUsd,
          o.totalUsd,
          o.collectedUsd,
        ]),
      ]);
      return;
    }

    if (tab === "accounts") {
      downloadCsv(`reporte-cuentas-${queryRange.from}.csv`, [
        ["Cuenta", "Banco", "Moneda", "Ingresos", "Salidas", "Diferencia", "Ingresos USD", "Salidas USD", "Diferencia USD", "Saldo actual"],
        ...data.accounts.items.map((a) => [
          a.name,
          a.bankName,
          a.currency,
          a.inflowsNative,
          a.outflowsNative,
          a.differenceNative,
          a.inflowsUsd,
          a.outflowsUsd,
          a.differenceUsd,
          a.balance,
        ]),
      ]);
      return;
    }

    if (tab === "payment-methods") {
      downloadCsv(`reporte-metodos-pago-${queryRange.from}.csv`, [
        ["Método", "Moneda", "Transacciones", "Ingresos", "Salidas", "Neto", "Equivalente USD"],
        ...data.paymentMethods.items.map((m) => [
          m.label,
          m.currency,
          m.count,
          m.inflowsNative,
          m.outflowsNative,
          m.netNative,
          m.netUsd,
        ]),
      ]);
      return;
    }

    downloadCsv(`reporte-inventario-${queryRange.to}.csv`, [
      ["Ítem", "Categoría", "Entradas", "Salidas", "Diferencia", "Total en inventario"],
      ...data.inventory.items.map((p) => [
        p.name,
        p.category ?? "Sin categoría",
        formatQty(p.inflows, p.unit),
        formatQty(p.outflows, p.unit),
        formatQty(p.difference, p.unit),
        formatQty(p.stock, p.unit),
      ]),
    ]);
  }

  function handleDownloadComplete() {
    if (!data) return;
    const rows: (string | number)[][] = [
      ["REPORTE COMPLETO", `${queryRange.from} a ${queryRange.to}`],
      [],
      ["--- RESUMEN DE PEDIDOS ---"],
      ["Órdenes", "Ingresos USD", "Costos USD", "Gastos financieros USD", "Utilidad neta USD"],
      [
        data.orders.summary.count,
        data.orders.summary.totalUsd,
        data.orders.summary.totalCostUsd,
        data.orders.summary.financialExpensesUsd,
        data.orders.summary.netProfitUsd,
      ],
      [],
      ["Orden", "Cliente", "Canal", "Fecha", "Métodos de pago", "Costo USD", "Facturación USD", "Cobrado USD"],
      ...data.orders.items.map((o) => [
        `#${String(o.number).padStart(6, "0")}`,
        o.customerName,
        o.channel,
        formatDateTime(o.createdAt),
        o.paymentMethods,
        o.costUsd,
        o.totalUsd,
        o.collectedUsd,
      ]),
      [],
      ["--- REPORTE DE CUENTAS ---"],
      ["Cuenta", "Moneda", "Ingresos", "Salidas", "Diferencia", "Total en cuenta"],
      ...data.accounts.items.map((a) => [
        a.name,
        a.currency,
        a.inflowsNative,
        a.outflowsNative,
        a.differenceNative,
        a.balance,
      ]),
      [],
      ["--- REPORTE POR MÉTODOS DE PAGO ---"],
      ["Método", "Moneda", "Transacciones", "Ingresos", "Equivalente USD"],
      ...data.paymentMethods.items.map((m) => [
        m.label,
        m.currency,
        m.count,
        m.inflowsNative,
        m.netUsd,
      ]),
      [],
      ["--- REPORTE DE INVENTARIO ---"],
      ["Ítem", "Categoría", "Entradas", "Salidas", "Diferencia", "Total en inventario"],
      ...data.inventory.items.map((p) => [
        p.name,
        p.category ?? "Sin categoría",
        formatQty(p.inflows, p.unit),
        formatQty(p.outflows, p.unit),
        formatQty(p.difference, p.unit),
        formatQty(p.stock, p.unit),
      ]),
    ];

    downloadCsv(`reporte-completo-${queryRange.from}.csv`, rows);
  }

  const activeMeta = TAB_META.find((t) => t.id === tab) ?? TAB_META[0];

  return (
    <section className="reports-page" aria-labelledby="reports-heading">
      <div className="reports-top-bar">
        <div className="reports-top-title">
          <FileSpreadsheet aria-hidden="true" size={22} />
          <h1 id="reports-heading">Reportes</h1>
        </div>

        <div className="reports-controls">
          <label className="reports-date-field">
            <span>Fecha y hora inicial</span>
            <input
              max={draftTo}
              onChange={(e) => setDraftFrom(e.target.value)}
              type="datetime-local"
              value={draftFrom}
            />
          </label>
          <label className="reports-date-field">
            <span>Fecha y hora final</span>
            <input
              min={draftFrom}
              onChange={(e) => setDraftTo(e.target.value)}
              type="datetime-local"
              value={draftTo}
            />
          </label>
          <button
            className="button-secondary reports-generate-btn"
            disabled={loading}
            onClick={generateReport}
            type="button"
          >
            <RefreshCw aria-hidden="true" className={loading ? "financial-spin" : ""} size={15} />
            <span>Generar</span>
          </button>
          <button
            className="button-primary"
            disabled={loading || !data}
            onClick={handleDownloadComplete}
            type="button"
          >
            <ArrowDownToLine aria-hidden="true" size={16} />
            <span>Reporte completo</span>
          </button>
        </div>
      </div>

      <div className="reports-tabs" role="tablist" aria-label="Tipos de reporte">
        {TAB_META.map((item) => (
          <button
            aria-selected={tab === item.id}
            className={`reports-tab${tab === item.id ? " is-active" : ""}`}
            key={item.id}
            onClick={() => setTab(item.id)}
            role="tab"
            type="button"
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="reports-section-header">
        <div>
          <h2>{activeMeta.title}</h2>
          {tab === "inventory" && data && (
            <p className="reports-subtitle">{data.inventory.items.length} ítems encontrados</p>
          )}
        </div>
        <button
          className="button-primary"
          disabled={loading || !data}
          onClick={handleDownloadTab}
          type="button"
        >
          <ArrowDownToLine aria-hidden="true" size={15} />
          <span>Descargar reporte</span>
        </button>
      </div>

      {error && (
        <div className="notice" role="alert">
          <AlertCircle aria-hidden="true" size={16} />
          <span>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="reports-loading">Cargando reporte...</div>
      ) : data ? (
        <>
          {tab === "orders" && (
            <>
              <div className="financial-metrics">
                <article className="financial-metric">
                  <div className="financial-metric-label">
                    <span>Órdenes</span>
                    <ShoppingCart aria-hidden="true" size={15} />
                  </div>
                  <strong>{data.orders.summary.count}</strong>
                </article>
                <article className="financial-metric">
                  <div className="financial-metric-label">
                    <span>Ingresos</span>
                    <CircleDollarSign aria-hidden="true" size={15} />
                  </div>
                  <strong className="financial-positive">{formatUsd(data.orders.summary.totalUsd)}</strong>
                </article>
                <article className="financial-metric">
                  <div className="financial-metric-label">
                    <span>Costos de pedidos</span>
                    <Boxes aria-hidden="true" size={15} />
                  </div>
                  <strong className="financial-negative">
                    {formatDeduction(data.orders.summary.totalCostUsd)}
                  </strong>
                </article>
                <article className="financial-metric">
                  <div className="financial-metric-label">
                    <span>Gastos financieros</span>
                    <CreditCard aria-hidden="true" size={15} />
                  </div>
                  <strong className="financial-negative">
                    {formatDeduction(data.orders.summary.financialExpensesUsd)}
                  </strong>
                </article>
                <article className="financial-metric financial-metric-highlight">
                  <div className="financial-metric-label">
                    <span>Utilidad neta</span>
                    <TrendingDown aria-hidden="true" size={15} />
                  </div>
                  <strong>{formatUsd(data.orders.summary.netProfitUsd)}</strong>
                </article>
              </div>

              <div className="customers-card">
                <div className="table-scroll">
                  <table className="customer-table">
                    <thead>
                      <tr>
                        <th>Orden</th>
                        <th>Cliente</th>
                        <th>Canal de pedido</th>
                        <th>Fecha</th>
                        <th>Métodos de pago</th>
                        <th>Costo de pedido</th>
                        <th>Facturación</th>
                        <th>Total cobrado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.orders.items.length === 0 ? (
                        <tr>
                          <td className="table-empty" colSpan={8}>
                            Sin movimientos en el período seleccionado.
                          </td>
                        </tr>
                      ) : (
                        data.orders.items.map((order) => (
                          <tr key={order.id}>
                            <td>
                              <strong className="report-order-number">
                                #{String(order.number).padStart(6, "0")}
                              </strong>
                            </td>
                            <td>{order.customerName}</td>
                            <td>{order.channel}</td>
                            <td>{formatDateTime(order.createdAt)}</td>
                            <td>{order.paymentMethods}</td>
                            <td>{formatUsd(order.costUsd)}</td>
                            <td><strong>{formatUsd(order.totalUsd)}</strong></td>
                            <td>{formatUsd(order.collectedUsd)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {tab === "accounts" && (
            <div className="reports-accounts-grid">
              {data.accounts.items.map((account) => {
                const isVes = account.currency === "VES";
                const diffNum = Number(account.differenceNative);
                return (
                  <article className="report-account-card" key={account.id}>
                    <h3>{account.name}:</h3>
                    <div className="report-account-rows">
                      <div className="report-account-row">
                        <span>{isVes ? "Ingresos Bs.:" : "Ingresos:"}</span>
                        <strong className="is-positive">
                          {isVes ? formatBs(account.inflowsNative) : formatUsd(account.inflowsNative)}
                        </strong>
                      </div>
                      {isVes && (
                        <div className="report-account-row is-sub">
                          <span>Ingresos USD:</span>
                          <span>{formatUsd(account.inflowsUsd)}</span>
                        </div>
                      )}

                      <div className="report-account-row">
                        <span>{isVes ? "Salidas Bs.:" : "Salidas:"}</span>
                        <strong className="is-negative">
                          {isVes ? formatBs(account.outflowsNative) : formatUsd(account.outflowsNative)}
                        </strong>
                      </div>
                      {isVes && (
                        <div className="report-account-row is-sub">
                          <span>Salidas USD:</span>
                          <span>{formatUsd(account.outflowsUsd)}</span>
                        </div>
                      )}

                      <div className="report-account-row">
                        <span>{isVes ? "Diferencia Bs.:" : "Diferencia:"}</span>
                        <strong className={diffNum < 0 ? "is-negative" : "is-positive"}>
                          {isVes ? formatBs(account.differenceNative) : formatUsd(account.differenceNative)}
                        </strong>
                      </div>
                      {isVes && (
                        <div className="report-account-row is-sub">
                          <span>Diferencia USD:</span>
                          <span>{formatUsd(account.differenceUsd)}</span>
                        </div>
                      )}
                    </div>

                    <div className="report-account-total">
                      <span>Total en cuenta:</span>
                      <strong>
                        {isVes ? formatBs(account.balance) : formatUsd(account.balance)}
                      </strong>
                    </div>
                  </article>
                );
              })}

              <article className="report-account-card is-summary">
                <h3>Totales:</h3>
                <div className="report-account-rows">
                  <div className="report-account-row">
                    <span>Ingresos:</span>
                    <strong className="is-positive">{formatUsd(data.accounts.totals.inflowsUsd)}</strong>
                  </div>
                  <div className="report-account-row">
                    <span>Salidas:</span>
                    <strong className="is-negative">{formatUsd(data.accounts.totals.outflowsUsd)}</strong>
                  </div>
                  <div className="report-account-row">
                    <span>Diferencia:</span>
                    <strong
                      className={
                        Number(data.accounts.totals.differenceUsd) < 0 ? "is-negative" : "is-positive"
                      }
                    >
                      {formatUsd(data.accounts.totals.differenceUsd)}
                    </strong>
                  </div>
                </div>
              </article>
            </div>
          )}

          {tab === "payment-methods" && (
            <div className="reports-accounts-grid">
              {data.paymentMethods.items.map((item) => {
                const isVes = item.currency === "VES";
                return (
                  <article className="report-account-card" key={`${item.method}-${item.currency}`}>
                    <div className="report-method-head">
                      <h3>{item.label}</h3>
                      <span className="report-method-badge">{item.currency} · {item.count} mov.</span>
                    </div>
                    <div className="report-account-rows">
                      <div className="report-account-row">
                        <span>{isVes ? "Ingresos Bs.:" : "Ingresos:"}</span>
                        <strong className="is-positive">
                          {isVes ? formatBs(item.inflowsNative) : formatUsd(item.inflowsNative)}
                        </strong>
                      </div>
                      {isVes && (
                        <div className="report-account-row is-sub">
                          <span>Ingresos USD:</span>
                          <span>{formatUsd(item.inflowsUsd)}</span>
                        </div>
                      )}
                      <div className="report-account-row">
                        <span>{isVes ? "Salidas Bs.:" : "Salidas:"}</span>
                        <strong className="is-negative">
                          {isVes ? formatBs(item.outflowsNative) : formatUsd(item.outflowsNative)}
                        </strong>
                      </div>
                      <div className="report-account-row">
                        <span>{isVes ? "Neto Bs.:" : "Neto:"}</span>
                        <strong>
                          {isVes ? formatBs(item.netNative) : formatUsd(item.netNative)}
                        </strong>
                      </div>
                      {isVes && (
                        <div className="report-account-row is-sub">
                          <span>Neto USD:</span>
                          <span>{formatUsd(item.netUsd)}</span>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}

              <article className="report-account-card is-summary">
                <h3>Totales:</h3>
                <div className="report-account-rows">
                  <div className="report-account-row">
                    <span>Ingresos:</span>
                    <strong className="is-positive">{formatUsd(data.paymentMethods.totals.inflowsUsd)}</strong>
                  </div>
                  <div className="report-account-row">
                    <span>Salidas:</span>
                    <strong className="is-negative">{formatUsd(data.paymentMethods.totals.outflowsUsd)}</strong>
                  </div>
                  <div className="report-account-row">
                    <span>Neto:</span>
                    <strong>{formatUsd(data.paymentMethods.totals.netUsd)}</strong>
                  </div>
                </div>
              </article>
            </div>
          )}

          {tab === "inventory" && (
            <div className="customers-card">
              <div className="table-scroll">
                <table className="customer-table">
                  <thead>
                    <tr>
                      <th>Ítem</th>
                      <th>Categoría</th>
                      <th>Entradas</th>
                      <th>Salidas</th>
                      <th>Diferencia</th>
                      <th>Total en inventario</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.inventory.items.length === 0 ? (
                      <tr>
                        <td className="table-empty" colSpan={6}>
                          No hay productos activos en el inventario.
                        </td>
                      </tr>
                    ) : (
                      data.inventory.items.map((product) => {
                        const diffNum = Number(product.difference);
                        return (
                          <tr key={product.id}>
                            <td><strong>{product.name}</strong></td>
                            <td>{product.category || "Sin categoría"}</td>
                            <td className="report-cell-positive">
                              {formatQty(product.inflows, product.unit)}
                            </td>
                            <td className="report-cell-negative">
                              {formatQty(product.outflows, product.unit)}
                            </td>
                            <td>
                              {diffNum > 0 ? `+${formatQty(product.difference, product.unit)}` : formatQty(product.difference, product.unit)}
                            </td>
                            <td>
                              <strong>{formatQty(product.stock, product.unit)}</strong>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      ) : null}
    </section>
  );
}
