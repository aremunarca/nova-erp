"use client";

import {
  AlertCircle,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  CircleHelp,
  FileUp,
  Plus,
  Search,
  UsersRound,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createCustomerTemplateCsv, parseCustomerCsv } from "@/lib/customer-csv";

type Customer = {
  id: string;
  name: string;
  documentId: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  active: boolean;
  createdAt: string;
  ordersCount?: number;
  totalSpentUsd?: string;
  averageTicketUsd?: string;
  lastPurchaseAt?: string | null;
  mostPurchasedProduct?: string | null;
};

type CustomerOrderItem = {
  id: string;
  saleId: string;
  saleNumber: number;
  productName: string;
  unit: string;
  quantity: number;
  subtotalUsd: string;
  createdAt: string;
};

type CustomerTopProduct = {
  productName: string;
  unit: string;
  totalQuantity: number;
  totalUsd: string;
};

type CustomerDetailResponse = {
  customer: Customer;
  orders: CustomerOrderItem[];
  topProducts: CustomerTopProduct[];
  stats: {
    ordersCount: number;
    totalSpentUsd: string;
    averageTicketUsd: string;
    lastPurchaseAt: string | null;
  };
};

type CustomerMetrics = {
  active: number;
  inactive: number;
  total: number;
};

type CustomerListResponse = {
  customers: Customer[];
  total: number;
  page: number;
  pageSize: number;
  metrics: CustomerMetrics;
};

type CustomerFields = {
  name: string;
  documentId: string;
  phone: string;
  email: string;
  address: string;
  active: boolean;
};

type StatusFilter = "all" | "active" | "inactive";

const emptyMetrics: CustomerMetrics = { active: 0, inactive: 0, total: 0 };
const pageSize = 10;

async function responseError(response: Response) {
  const body: unknown = await response.json();
  const message =
    typeof body === "object" &&
    body !== null &&
    "error" in body &&
    typeof body.error === "string"
      ? body.error
      : "La solicitud no pudo completarse.";

  if (!response.ok) {
    throw new Error(message);
  }

  return body;
}

function createCustomerCsv(customers: Customer[]) {
  const rows = [
    ["Nombre", "Cédula", "Teléfono", "Correo", "Dirección"],
    ...customers.map((customer) => [
      customer.name,
      customer.documentId ?? "",
      customer.phone ?? "",
      customer.email ?? "",
      customer.address ?? "",
    ]),
  ];

  return `\uFEFF${rows
    .map((row) => row.map((value) => `"${value.replace(/"/g, '""')}"`).join(";"))
    .join("\r\n")}`;
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Ocurrió un error inesperado.";
}

function formatUsd(value: string | number) {
  const amount = typeof value === "number" ? value : Number(value);
  return `$${new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0)}`;
}

function formatRelativeDate(isoDate: string) {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "—";
  const diffMs = Date.now() - date.getTime();
  const diffDays = Math.max(0, Math.floor(diffMs / 86_400_000));
  if (diffDays === 0) return "Hoy";
  if (diffDays === 1) return "Ayer";
  if (diffDays < 7) return `Hace ${diffDays} días`;
  const diffWeeks = Math.floor(diffDays / 7);
  if (diffWeeks === 1) return "Hace 1 semana";
  if (diffWeeks < 8) return `Hace ${diffWeeks} semanas`;
  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths <= 1) return "Hace 1 mes";
  if (diffMonths < 12) return `Hace ${diffMonths} meses`;
  const diffYears = Math.floor(diffDays / 365);
  return diffYears === 1 ? "Hace 1 año" : `Hace ${diffYears} años`;
}

export function CustomersModule() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [metrics, setMetrics] = useState(emptyMetrics);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [filterOpen, setFilterOpen] = useState(false);
  const [formCustomer, setFormCustomer] = useState<Customer | null | "new">(null);
  const [detailsCustomer, setDetailsCustomer] = useState<Customer | null>(null);
  const [deleteCustomer, setDeleteCustomer] = useState<Customer | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams({
        search,
        status,
        page: String(page),
        pageSize: String(pageSize),
      });

      try {
        const response = await fetch(`/api/customers?${params}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const body = (await responseError(response)) as CustomerListResponse;
        if (page > 1 && (page - 1) * pageSize >= body.total) {
          setPage(Math.max(1, Math.ceil(body.total / pageSize)));
          return;
        }
        setCustomers(body.customers);
        setMetrics(body.metrics);
        setTotal(body.total);
      } catch (requestError) {
        if (!controller.signal.aborted) {
          setCustomers([]);
          setMetrics(emptyMetrics);
          setTotal(0);
          setError(errorMessage(requestError));
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 120);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [page, reload, search, status]);

  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const firstResult = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastResult = Math.min(page * pageSize, total);

  function updateSearch(value: string) {
    setSearch(value);
    setPage(1);
  }

  async function importCustomers(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;

    setError(null);
    setNotice(null);
    if (file.size > 2_000_000) {
      setError("El archivo supera el límite de 2 MB.");
      return;
    }

    setBusy(true);
    try {
      const rows = parseCustomerCsv(await file.text());
      const response = await fetch("/api/customers/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customers: rows }),
      });
      const result = (await responseError(response)) as { imported: number };
      setNotice(`Se importaron ${result.imported} clientes.`);
      setPage(1);
      setReload((value) => value + 1);
    } catch (importError) {
      setError(errorMessage(importError));
    } finally {
      setBusy(false);
    }
  }

  async function exportCustomers() {
    setError(null);
    setBusy(true);
    try {
      const allCustomers: Customer[] = [];
      let exportPage = 1;
      let exportTotal = 0;

      do {
        const params = new URLSearchParams({
          search,
          status,
          page: String(exportPage),
          pageSize: "50",
        });
        const response = await fetch(`/api/customers?${params}`, { cache: "no-store" });
        const result = (await responseError(response)) as CustomerListResponse;
        allCustomers.push(...result.customers);
        exportTotal = result.total;
        exportPage += 1;
      } while (allCustomers.length < exportTotal);

      const blob = new Blob([createCustomerCsv(allCustomers)], {
        type: "text/csv;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "clientes.csv";
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      setNotice(`Se exportaron ${allCustomers.length} clientes.`);
    } catch (exportError) {
      setError(errorMessage(exportError));
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleteCustomer) return;

    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/customers/${deleteCustomer.id}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        await responseError(response);
      }
      setDeleteCustomer(null);
      setDetailsCustomer(null);
      setNotice(`Se eliminó a ${deleteCustomer.name}.`);
      setReload((value) => value + 1);
    } catch (deleteError) {
      setError(errorMessage(deleteError));
    } finally {
      setBusy(false);
    }
  }

  function finishSave(customer: Customer, isNew: boolean) {
    setFormCustomer(null);
    setDetailsCustomer(customer);
    setNotice(isNew ? "Cliente registrado correctamente." : "Cambios guardados.");
    setReload((value) => value + 1);
  }

  return (
    <section className="customers-page" aria-labelledby="customers-title">
      {detailsCustomer ? (
        <CustomerDetailView
          key={detailsCustomer.id}
          customer={detailsCustomer}
          onBack={() => setDetailsCustomer(null)}
          onDelete={() => setDeleteCustomer(detailsCustomer)}
          onEdit={() => setFormCustomer(detailsCustomer)}
        />
      ) : (
        <>
          <div className="module-heading">
            <div>
              <div className="module-title">
                <UsersRound aria-hidden="true" size={24} />
                <h1 id="customers-title">Clientes</h1>
              </div>
              <p>Lista de clientes del comercio.</p>
            </div>
            <label className="search-box">
              <Search aria-hidden="true" size={17} />
              <input
                aria-label="Buscar clientes"
                onChange={(event) => updateSearch(event.currentTarget.value)}
                placeholder="Buscar clientes..."
                type="search"
                value={search}
              />
            </label>
          </div>

          <div className="metric-grid" aria-live="polite">
            <MetricCard label="Clientes activos" value={metrics.active} tone="active" />
            <MetricCard label="Clientes inactivos" value={metrics.inactive} tone="inactive" />
            <MetricCard label="Clientes totales" value={metrics.total} tone="total" />
          </div>

          <div className="customers-card">
        <div className="toolbar">
          <div className="toolbar-left">
            <input
              accept=".csv,text/csv"
              aria-label="Seleccionar archivo CSV para importar"
              hidden
              onChange={importCustomers}
              ref={fileInput}
              type="file"
            />
            <button
              className="button-primary"
              disabled={busy}
              onClick={() => fileInput.current?.click()}
              type="button"
            >
              <FileUp aria-hidden="true" size={15} />
              Carga masiva de clientes
            </button>
            <button
              className="button-secondary"
              disabled={busy}
              onClick={() => {
                const blob = new Blob([createCustomerTemplateCsv()], { type: "text/csv;charset=utf-8" });
                const url = URL.createObjectURL(blob);
                const anchor = document.createElement("a");
                anchor.href = url;
                anchor.download = "plantilla-clientes.csv";
                anchor.click();
                URL.revokeObjectURL(url);
                setNotice("Plantilla de clientes con ejemplos descargada.");
              }}
              type="button"
            >
              <ArrowDownToLine aria-hidden="true" size={15} />
              Plantilla CSV
            </button>
            <button
              className="button-primary"
              disabled={busy}
              onClick={() => setFormCustomer("new")}
              type="button"
            >
              <Plus aria-hidden="true" size={16} />
              Registrar cliente
            </button>
            <div className="filter-wrap">
              <button
                aria-expanded={filterOpen}
                className="button-secondary"
                onClick={() => setFilterOpen((open) => !open)}
                type="button"
              >
                Filtrar
                <ChevronDown aria-hidden="true" size={14} />
              </button>
              {filterOpen && (
                <div className="filter-menu" role="group" aria-label="Filtrar por estado">
                  {(
                    [
                      ["all", "Todos"],
                      ["active", "Activos"],
                      ["inactive", "Inactivos"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      className={`filter-option${status === value ? " selected" : ""}`}
                      key={value}
                      onClick={() => {
                        setStatus(value);
                        setPage(1);
                        setFilterOpen(false);
                      }}
                      type="button"
                    >
                      {label}
                      {status === value && <Check aria-hidden="true" size={14} />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <button
            aria-label="Exportar clientes a CSV"
            className="button-primary export-button"
            disabled={busy}
            onClick={exportCustomers}
            title="Exportar clientes a CSV"
            type="button"
          >
            <ArrowDownToLine aria-hidden="true" size={17} />
          </button>
        </div>

        {error && (
          <div className="notice" role="alert">
            <AlertCircle aria-hidden="true" size={16} />
            <span>{error}</span>
          </div>
        )}
        {notice && !error && (
          <div className="notice info" role="status">
            <Check aria-hidden="true" size={16} />
            <span>{notice}</span>
            <button
              aria-label="Cerrar aviso"
              className="icon-button"
              onClick={() => setNotice(null)}
              type="button"
            >
              <X size={15} />
            </button>
          </div>
        )}

        <div className="table-scroll">
          <table className="customer-table">
            <thead>
              <tr>
                <th scope="col">Estado</th>
                <th scope="col">Cédula</th>
                <th scope="col">Nombre</th>
                <th scope="col">Producto más comprado</th>
                <th scope="col">Última compra</th>
                <th scope="col">Órdenes</th>
                <th scope="col">Total gastado</th>
                <th scope="col">Ticket promedio</th>
              </tr>
            </thead>
            <tbody aria-live="polite">
              {loading ? (
                <tr>
                  <td className="table-empty" colSpan={8}>Cargando clientes...</td>
                </tr>
              ) : customers.length > 0 ? (
                customers.map((customer) => (
                  <tr
                    className="customer-row-clickable"
                    key={customer.id}
                    onClick={() => setDetailsCustomer(customer)}
                  >
                    <td>
                      <span className={`status-pill ${customer.active ? "active" : "inactive"}`}>
                        {customer.active ? "Activo" : "Inactivo"}
                      </span>
                    </td>
                    <td>{customer.documentId || "—"}</td>
                    <td>
                      <button
                        className="customer-name"
                        onClick={(event) => {
                          event.stopPropagation();
                          setDetailsCustomer(customer);
                        }}
                        type="button"
                      >
                        {customer.name}
                      </button>
                    </td>
                    <td>{customer.mostPurchasedProduct || "—"}</td>
                    <td>{customer.lastPurchaseAt ? formatRelativeDate(customer.lastPurchaseAt) : "—"}</td>
                    <td>{customer.ordersCount && customer.ordersCount > 0 ? customer.ordersCount : "—"}</td>
                    <td>
                      {customer.ordersCount && customer.ordersCount > 0
                        ? formatUsd(customer.totalSpentUsd ?? 0)
                        : "—"}
                    </td>
                    <td>
                      {customer.ordersCount && customer.ordersCount > 0
                        ? formatUsd(customer.averageTicketUsd ?? 0)
                        : "—"}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td className="table-empty" colSpan={8}>
                    {error
                      ? "La lista no está disponible hasta resolver el error de conexión."
                      : search || status !== "all"
                        ? "No hay clientes que coincidan con la búsqueda."
                        : "Todavía no hay clientes registrados."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="table-footer">
          <span>
            {total === 0
              ? "0 resultados"
              : `${firstResult}–${lastResult} de ${total} resultados`}
          </span>
          <div aria-label="Paginación" className="pagination">
            <button
              aria-label="Página anterior"
              disabled={page <= 1 || loading}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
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
              onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
              type="button"
            >
              <ArrowRight aria-hidden="true" size={15} />
            </button>
          </div>
        </div>
      </div>
        </>
      )}

      {formCustomer !== null && (
        <CustomerFormDialog
          customer={formCustomer === "new" ? null : formCustomer}
          onClose={() => setFormCustomer(null)}
          onSaved={(customer) => finishSave(customer, formCustomer === "new")}
        />
      )}

      {deleteCustomer && (
        <div className="dialog-backdrop" onClick={() => setDeleteCustomer(null)}>
          <section
            aria-labelledby="delete-title"
            aria-modal="true"
            className="dialog"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <div className="dialog-header">
              <div>
                <h2 id="delete-title">Eliminar cliente</h2>
                <p>Esta acción no se puede deshacer.</p>
              </div>
              <button
                aria-label="Cerrar"
                className="icon-button"
                onClick={() => setDeleteCustomer(null)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>
            <div className="dialog-body">
              ¿Seguro que deseas eliminar a <strong>{deleteCustomer.name}</strong>?
            </div>
            {error && <p className="dialog-error" role="alert">{error}</p>}
            <div className="dialog-actions">
              <button
                className="button-secondary"
                disabled={busy}
                onClick={() => setDeleteCustomer(null)}
                type="button"
              >
                Cancelar
              </button>
              <button
                className="button-danger"
                disabled={busy}
                onClick={confirmDelete}
                type="button"
              >
                {busy ? "Eliminando..." : "Eliminar"}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}

function MetricCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "active" | "inactive" | "total";
}) {
  return (
    <article className={`metric-card ${tone}`}>
      <div className="metric-label">
        {label}
        <span aria-label={`Información: ${label.toLowerCase()}`} title={label}>
          <CircleHelp aria-hidden="true" size={16} />
        </span>
      </div>
      <div className="metric-value">{value.toLocaleString("es-VE")}</div>
    </article>
  );
}

function CustomerFormDialog({
  customer,
  onClose,
  onSaved,
}: {
  customer: Customer | null;
  onClose: () => void;
  onSaved: (customer: Customer) => void;
}) {
  const [fields, setFields] = useState<CustomerFields>({
    name: customer?.name ?? "",
    documentId: customer?.documentId ?? "",
    phone: customer?.phone ?? "",
    email: customer?.email ?? "",
    address: customer?.address ?? "",
    active: customer?.active ?? true,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateField<K extends keyof CustomerFields>(key: K, value: CustomerFields[K]) {
    setFields((current) => ({ ...current, [key]: value }));
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);

    try {
      const response = await fetch(
        customer ? `/api/customers/${customer.id}` : "/api/customers",
        {
          method: customer ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(fields),
        },
      );
      const result = (await responseError(response)) as { customer: Customer };
      onSaved(result.customer);
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <section
        aria-labelledby="customer-form-title"
        aria-modal="true"
        className="dialog"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
      >
        <div className="dialog-header">
          <div>
            <h2 id="customer-form-title">
              {customer ? "Editar cliente" : "Registrar cliente"}
            </h2>
            <p>Completa los datos de contacto del cliente.</p>
          </div>
          <button aria-label="Cerrar" className="icon-button" onClick={onClose} type="button">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={save}>
          <div className="dialog-body">
            <div className="form-grid">
              <FormField label="Nombre completo *">
                <input
                  autoComplete="name"
                  maxLength={160}
                  onChange={(event) => updateField("name", event.currentTarget.value)}
                  required
                  value={fields.name}
                />
              </FormField>
              <FormField label="Cédula / documento">
                <input
                  maxLength={32}
                  onChange={(event) => updateField("documentId", event.currentTarget.value)}
                  value={fields.documentId}
                />
              </FormField>
              <FormField label="Teléfono">
                <input
                  autoComplete="tel"
                  maxLength={40}
                  onChange={(event) => updateField("phone", event.currentTarget.value)}
                  value={fields.phone}
                />
              </FormField>
              <FormField label="Correo electrónico">
                <input
                  autoComplete="email"
                  maxLength={191}
                  onChange={(event) => updateField("email", event.currentTarget.value)}
                  type="email"
                  value={fields.email}
                />
              </FormField>
              <FormField className="full" label="Dirección">
                <textarea
                  maxLength={255}
                  onChange={(event) => updateField("address", event.currentTarget.value)}
                  value={fields.address}
                />
              </FormField>
              {customer && (
                <label className="form-check">
                  <input
                    checked={fields.active}
                    onChange={(event) => updateField("active", event.currentTarget.checked)}
                    type="checkbox"
                  />
                  Cliente activo
                </label>
              )}
            </div>
          </div>
          {error && <p className="dialog-error" role="alert">{error}</p>}
          <div className="dialog-actions">
            <button className="button-secondary" disabled={saving} onClick={onClose} type="button">
              Cancelar
            </button>
            <button className="button-primary" disabled={saving} type="submit">
              {saving ? "Guardando..." : "Guardar cliente"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function FormField({
  children,
  className = "",
  label,
}: {
  children: React.ReactNode;
  className?: string;
  label: string;
}) {
  return (
    <div className={`form-field ${className}`}>
      <label>
        {label}
        {children}
      </label>
    </div>
  );
}

function CustomerDetailView({
  customer,
  onBack,
  onDelete,
  onEdit,
}: {
  customer: Customer;
  onBack: () => void;
  onDelete: () => void;
  onEdit: () => void;
}) {
  const [detail, setDetail] = useState<CustomerDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    fetch(`/api/customers/${customer.id}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((res) => responseError(res))
      .then((body) => {
        if (!controller.signal.aborted) {
          setError(null);
          setDetail(body as CustomerDetailResponse);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(errorMessage(err));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [customer.id]);

  const profile = detail?.customer ?? customer;
  const orders = detail?.orders ?? [];
  const topProducts = detail?.topProducts ?? [];
  const avgTicket = detail?.stats.averageTicketUsd ?? customer.averageTicketUsd ?? "0.00";
  const lastOrderAt = detail?.stats.lastPurchaseAt ?? customer.lastPurchaseAt ?? null;

  return (
    <div className="customer-detail-view">
      <button className="customer-back-link" onClick={onBack} type="button">
        <ArrowLeft aria-hidden="true" size={16} />
        <span>Volver a Clientes</span>
      </button>

      {error && (
        <div className="notice" role="alert">
          <AlertCircle aria-hidden="true" size={16} />
          <span>{error}</span>
        </div>
      )}

      <div className="customer-detail-layout">
        <aside className="customer-profile-card">
          <div className="customer-profile-head">
            <h1 id="customers-title">{profile.name}</h1>
            <span className={`status-pill ${profile.active ? "active" : "inactive"}`}>
              {profile.active ? "Activo" : "Inactivo"}
            </span>
          </div>

          <dl className="customer-profile-meta">
            <div>
              <dt>Cédula:</dt>
              <dd>{profile.documentId || "—"}</dd>
            </div>
            <div>
              <dt>Teléfono:</dt>
              <dd>{profile.phone || "—"}</dd>
            </div>
            <div>
              <dt>Correo:</dt>
              <dd>{profile.email || "—"}</dd>
            </div>
            <div>
              <dt>Dirección:</dt>
              <dd>{profile.address || "—"}</dd>
            </div>
          </dl>

          <div className="customer-profile-actions">
            <button className="button-secondary" onClick={onDelete} type="button">
              Eliminar
            </button>
            <button className="button-secondary" onClick={onEdit} type="button">
              Editar
            </button>
          </div>
        </aside>

        <div className="customer-detail-main">
          <section className="customer-detail-card" aria-labelledby="orders-section-title">
            <div className="customer-detail-card-head">
              <h2 id="orders-section-title">Órdenes</h2>
              {orders.length > 0 && (
                <span className="customer-detail-count">{orders.length} ítems</span>
              )}
            </div>
            <div className="customer-orders-scroll">
              <table className="customer-orders-table">
                <thead>
                  <tr>
                    <th scope="col">Producto</th>
                    <th scope="col">Cantidad</th>
                    <th scope="col">Monto</th>
                    <th scope="col">Fecha</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td className="table-empty" colSpan={4}>Cargando órdenes...</td>
                    </tr>
                  ) : orders.length > 0 ? (
                    orders.map((order) => (
                      <tr key={order.id}>
                        <td className="customer-order-product">{order.productName}</td>
                        <td>x{Number.isInteger(order.quantity) ? order.quantity : order.quantity.toFixed(2)}</td>
                        <td>{formatUsd(order.subtotalUsd)}</td>
                        <td>{formatRelativeDate(order.createdAt)}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td className="table-empty" colSpan={4}>
                        Este cliente todavía no tiene órdenes registradas.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="customer-detail-card" aria-labelledby="top-products-title">
            <h2 id="top-products-title">Productos más comprados</h2>
            {loading ? (
              <p className="customer-detail-empty">Cargando productos...</p>
            ) : topProducts.length > 0 ? (
              <div className="customer-top-products">
                {topProducts.map((product, index) => (
                  <article className="customer-top-product-card" key={`${product.productName}-${index}`}>
                    <span className="customer-top-product-rank">{index + 1}.</span>
                    <div className="customer-top-product-info">
                      <strong title={product.productName}>{product.productName}</strong>
                      <span>{formatUsd(product.totalUsd)}</span>
                      <small>
                        {Number.isInteger(product.totalQuantity)
                          ? product.totalQuantity
                          : product.totalQuantity.toFixed(2)}{" "}
                        {product.unit}
                      </small>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="customer-detail-empty">
                Sin productos comprados todavía.
              </p>
            )}
          </section>

          <div className="customer-detail-kpis">
            <article className="customer-detail-kpi">
              <div className="customer-detail-kpi-label">
                <span>Ticket promedio</span>
                <CircleHelp aria-hidden="true" size={14} />
              </div>
              <strong>{formatUsd(avgTicket)}</strong>
            </article>
            <article className="customer-detail-kpi">
              <div className="customer-detail-kpi-label">
                <span>Última orden</span>
              </div>
              <strong>{lastOrderAt ? formatRelativeDate(lastOrderAt) : "Sin órdenes"}</strong>
            </article>
          </div>
        </div>
      </div>
    </div>
  );
}
