"use client";

import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Search,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  DeliveryNoteModal,
  type DeliveryNoteCompany,
  type DeliveryNoteSale,
} from "@/components/delivery-note-modal";
import { SearchableSelect } from "@/components/searchable-select";

type SalesHistoryResponse = {
  company: DeliveryNoteCompany | null;
  total: number;
  page: number;
  pageSize: number;
  sales: DeliveryNoteSale[];
};

const METHOD_LABELS: Record<string, string> = {
  CASH: "Efectivo",
  CARD: "Tarjeta",
  TRANSFER: "Transferencia",
};

function fmtUsd(value: string | number) {
  const n = Number(value);
  return `$${new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(n) ? n : 0)}`;
}

function fmtBs(value: string | number) {
  const n = Number(value);
  return `Bs. ${new Intl.NumberFormat("es-VE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(n) ? n : 0)}`;
}

function fmtDateTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("es-VE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function SalesHistoryModule() {
  const [sales, setSales] = useState<DeliveryNoteSale[]>([]);
  const [company, setCompany] = useState<DeliveryNoteCompany | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [search, setSearch] = useState("");
  const [condition, setCondition] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [selectedSale, setSelectedSale] = useState<DeliveryNoteSale | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams({
        search,
        page: String(page),
      });
      if (condition === "CASH" || condition === "CREDIT") params.set("condition", condition);
      if (from) params.set("from", from);
      if (to) params.set("to", to);

      try {
        const res = await fetch(`/api/sales?${params}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || "No se pudo cargar el registro de ventas.");
        const data = body as SalesHistoryResponse;
        setSales(data.sales);
        setCompany(data.company);
        setTotal(data.total);
        setPageSize(data.pageSize);
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "Error al cargar las ventas.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 150);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [search, condition, from, to, page, reload]);

  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  return (
    <section aria-labelledby="sales-history-title" className="customers-page">
      <div className="module-heading">
        <div>
          <div className="module-title">
            <Receipt aria-hidden="true" size={24} />
            <h1 id="sales-history-title">Registro de ventas</h1>
          </div>
          <p>Consulta las órdenes emitidas y reimprime notas de entrega en carta o 80mm.</p>
        </div>
        <div className="home-heading-actions">
          <button
            aria-label="Actualizar ventas"
            className="financial-refresh"
            disabled={loading}
            onClick={() => setReload((n) => n + 1)}
            title="Actualizar"
            type="button"
          >
            <RefreshCw aria-hidden="true" className={loading ? "financial-spin" : ""} size={16} />
          </button>
          <Link className="button-primary" href="/ventas">
            <Plus aria-hidden="true" size={16} />
            <span>Nueva venta</span>
          </Link>
        </div>
      </div>

      <div className="customers-card">
        <div className="toolbar sales-history-toolbar">
          <label className="search-box inventory-search">
            <Search aria-hidden="true" size={17} />
            <input
              aria-label="Buscar por número, cliente o producto"
              onChange={(e) => {
                setSearch(e.currentTarget.value);
                setPage(1);
              }}
              placeholder="Buscar # orden, cliente o producto…"
              type="search"
              value={search}
            />
          </label>
          <div className="reports-controls">
            <div style={{ minWidth: "155px" }}>
              <SearchableSelect
                ariaLabel="Filtrar por condición"
                onChange={(val) => {
                  setCondition(val);
                  setPage(1);
                }}
                options={[
                  { value: "all", label: "Todas las condiciones" },
                  { value: "CASH", label: "Contado" },
                  { value: "CREDIT", label: "Crédito" },
                ]}
                searchPlaceholder="Condición..."
                value={condition}
              />
            </div>
            <label className="reports-date-field">
              <span>Desde</span>
              <input
                onChange={(e) => {
                  setFrom(e.currentTarget.value);
                  setPage(1);
                }}
                type="date"
                value={from}
              />
            </label>
            <label className="reports-date-field">
              <span>Hasta</span>
              <input
                onChange={(e) => {
                  setTo(e.currentTarget.value);
                  setPage(1);
                }}
                type="date"
                value={to}
              />
            </label>
          </div>
        </div>

        {error && (
          <div className="notice" role="alert">
            <AlertCircle aria-hidden="true" size={16} />
            <span>{error}</span>
          </div>
        )}

        <div className="table-scroll">
          <table className="customer-table">
            <thead>
              <tr>
                <th>Orden</th>
                <th>Fecha</th>
                <th>Cliente</th>
                <th>Condición</th>
                <th>Pagos</th>
                <th>Ítems</th>
                <th>Total USD</th>
                <th>Total Bs</th>
                <th style={{ textAlign: "right" }}>Nota</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td className="table-empty" colSpan={9}>Cargando ventas…</td>
                </tr>
              ) : sales.length === 0 ? (
                <tr>
                  <td className="table-empty" colSpan={9}>
                    No se encontraron ventas con los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                sales.map((sale) => {
                  const paymentText =
                    sale.payments.length > 0
                      ? Array.from(
                          new Set(
                            sale.payments.map(
                              (p) => `${METHOD_LABELS[p.method] ?? p.method} (${p.currency})`,
                            ),
                          ),
                        ).join(" + ")
                      : sale.paymentCondition === "CREDIT"
                        ? "Crédito"
                        : "—";
                  return (
                    <tr key={sale.id}>
                      <td>
                        <strong className="report-order-number">
                          #{String(sale.number).padStart(6, "0")}
                        </strong>
                      </td>
                      <td>{fmtDateTime(sale.createdAt)}</td>
                      <td>{sale.customer?.name ?? "Sin cliente"}</td>
                      <td>
                        <span
                          className={`status-pill ${sale.paymentCondition === "CREDIT" ? "inactive" : "active"}`}
                        >
                          {sale.paymentCondition === "CREDIT" ? "Crédito" : "Contado"}
                        </span>
                      </td>
                      <td>{paymentText}</td>
                      <td>{sale.items.length}</td>
                      <td><strong>{fmtUsd(sale.totalUsd)}</strong></td>
                      <td>{fmtBs(sale.totalBs)}</td>
                      <td style={{ textAlign: "right" }}>
                        <button
                          className="button-secondary"
                          onClick={() => setSelectedSale(sale)}
                          style={{ minHeight: "32px", padding: "0 10px", fontSize: "12px" }}
                          type="button"
                        >
                          <Printer size={14} /> Ver / Imprimir
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="table-footer">
          <span>
            {total} venta{total === 1 ? "" : "s"} · Página {page} de {pageCount}
          </span>
          <div aria-label="Paginación" className="pagination">
            <button
              aria-label="Página anterior"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              type="button"
            >
              <ArrowLeft aria-hidden="true" size={15} />
            </button>
            <button aria-current="page" className="current" type="button">
              {page}
            </button>
            <button
              aria-label="Página siguiente"
              disabled={page >= pageCount || loading}
              onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
              type="button"
            >
              <ArrowRight aria-hidden="true" size={15} />
            </button>
          </div>
        </div>
      </div>

      {selectedSale && (
        <DeliveryNoteModal
          company={company}
          onClose={() => setSelectedSale(null)}
          sale={selectedSale}
          title={`Nota de entrega #${selectedSale.number}`}
        />
      )}
    </section>
  );
}
