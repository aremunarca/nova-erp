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
import { parseCustomerCsv } from "@/lib/customer-csv";

type Customer = {
  id: string;
  name: string;
  documentId: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  active: boolean;
  createdAt: string;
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
                  <tr key={customer.id}>
                    <td>
                      <span className={`status-pill ${customer.active ? "active" : "inactive"}`}>
                        {customer.active ? "Activo" : "Inactivo"}
                      </span>
                    </td>
                    <td>{customer.documentId || "—"}</td>
                    <td>
                      <button
                        className="customer-name"
                        onClick={() => setDetailsCustomer(customer)}
                        type="button"
                      >
                        {customer.name}
                      </button>
                    </td>
                    <td>—</td>
                    <td>—</td>
                    <td>—</td>
                    <td>—</td>
                    <td>—</td>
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

      {formCustomer !== null && (
        <CustomerFormDialog
          customer={formCustomer === "new" ? null : formCustomer}
          onClose={() => setFormCustomer(null)}
          onSaved={(customer) => finishSave(customer, formCustomer === "new")}
        />
      )}

      {detailsCustomer && (
        <CustomerDetailsDialog
          customer={detailsCustomer}
          onClose={() => setDetailsCustomer(null)}
          onDelete={() => {
            setDeleteCustomer(detailsCustomer);
            setDetailsCustomer(null);
          }}
          onEdit={() => {
            setFormCustomer(detailsCustomer);
            setDetailsCustomer(null);
          }}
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

function CustomerDetailsDialog({
  customer,
  onClose,
  onDelete,
  onEdit,
}: {
  customer: Customer;
  onClose: () => void;
  onDelete: () => void;
  onEdit: () => void;
}) {
  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <section
        aria-labelledby="customer-details-title"
        aria-modal="true"
        className="dialog wide"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
      >
        <div className="dialog-header">
          <div>
            <h2 id="customer-details-title">{customer.name}</h2>
            <p>
              <span className={`status-pill ${customer.active ? "active" : "inactive"}`}>
                {customer.active ? "Activo" : "Inactivo"}
              </span>
            </p>
          </div>
          <button aria-label="Cerrar" className="icon-button" onClick={onClose} type="button">
            <X size={18} />
          </button>
        </div>
        <div className="dialog-body">
          <div className="detail-profile">
            <DetailItem label="Cédula / documento" value={customer.documentId || "—"} />
            <DetailItem label="Teléfono" value={customer.phone || "—"} />
            <DetailItem label="Correo" value={customer.email || "—"} />
            <DetailItem label="Dirección" value={customer.address || "—"} />
          </div>
          <section className="history-card" aria-labelledby="purchase-history-title">
            <h3 id="purchase-history-title">Historial de compras</h3>
            <p>
              Todavía no hay compras asociadas. El historial y los productos más comprados se
              conectarán con el módulo Ventas.
            </p>
          </section>
        </div>
        <div className="dialog-actions">
          <button className="button-danger" onClick={onDelete} type="button">
            Eliminar
          </button>
          <button className="button-secondary" onClick={onClose} type="button">
            Cerrar
          </button>
          <button className="button-primary" onClick={onEdit} type="button">
            Editar
          </button>
        </div>
      </section>
    </div>
  );
}

function DetailItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="detail-item">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
