"use client";

import {
  AlertCircle,
  Check,
  CircleDollarSign,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { SearchableSelect } from "@/components/searchable-select";

type ExpenseRow = {
  id: string;
  type: "FIXED" | "VARIABLE";
  status: "PAID" | "PENDING";
  name: string;
  description: string | null;
  amountUsd: string;
  paidUsd: string;
  unpaidUsd: string;
  expenseDate: string;
  dueDate: string | null;
  daysRemaining: number | null;
  bankAccount: { id: string; name: string; currency: "USD" | "VES" } | null;
};

type ExpensesPayload = {
  month: number;
  year: number;
  summary: {
    totalUsd: string;
    fixedUsd: string;
    variableUsd: string;
  };
  fixed: ExpenseRow[];
  variable: ExpenseRow[];
};

type BankAccountItem = {
  id: string;
  name: string;
  currency: "USD" | "VES";
  balance: string;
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
  const num = typeof value === "number" ? value : Number(value);
  return `$${new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0)}`;
}

function formatDate(iso: string | null) {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00.000Z` : iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("es-VE", { day: "2-digit", month: "short", year: "numeric" });
}

export function ExpensesModule({
  currentMonth,
  currentYear,
  todayIso,
  openNewByDefault = false,
}: {
  currentMonth: number;
  currentYear: number;
  todayIso: string;
  openNewByDefault?: boolean;
}) {
  const [month, setMonth] = useState(currentMonth);
  const [year, setYear] = useState(currentYear);
  const [search, setSearch] = useState("");
  const [data, setData] = useState<ExpensesPayload | null>(null);
  const [bankAccounts, setBankAccounts] = useState<BankAccountItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  const [createOpen, setCreateOpen] = useState(openNewByDefault);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({
    type: "VARIABLE" as "FIXED" | "VARIABLE",
    status: "PAID" as "PAID" | "PENDING",
    name: "",
    description: "",
    amountUsd: "",
    expenseDate: todayIso,
    dueDate: "",
    bankAccountId: "",
  });

  const [settleTarget, setSettleTarget] = useState<ExpenseRow | null>(null);
  const [settleBankId, setSettleBankId] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams({
        month: String(month),
        year: String(year),
        search,
      });
      try {
        const res = await fetch(`/api/expenses?${params}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || "No se pudieron cargar los gastos.");
        if (!controller.signal.aborted) {
          setData(body as ExpensesPayload);
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "Error al cargar los gastos.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 140);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [month, year, search, reload]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/bank-accounts?status=active", { cache: "no-store", signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { accounts?: BankAccountItem[] } | null) => {
        if (!controller.signal.aborted && Array.isArray(body?.accounts)) {
          setBankAccounts(body.accounts);
        }
      })
      .catch(() => null);
    return () => controller.abort();
  }, [reload]);

  function openCreateModal() {
    setFormError(null);
    setForm({
      type: "VARIABLE",
      status: "PAID",
      name: "",
      description: "",
      amountUsd: "",
      expenseDate: todayIso,
      dueDate: "",
      bankAccountId: "",
    });
    setCreateOpen(true);
  }

  async function submitExpense(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setFormError(null);
    try {
      const res = await fetch("/api/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: form.type,
          status: form.status,
          name: form.name.trim(),
          description: form.description.trim() || null,
          amountUsd: Number(form.amountUsd),
          expenseDate: form.expenseDate || undefined,
          dueDate: form.dueDate || null,
          bankAccountId: form.status === "PAID" && form.bankAccountId ? form.bankAccountId : null,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "No se pudo registrar el gasto.");
      setCreateOpen(false);
      setNotice("Gasto registrado correctamente.");
      setReload((n) => n + 1);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Error al guardar el gasto.");
    } finally {
      setSaving(false);
    }
  }

  async function confirmSettle(event: FormEvent) {
    event.preventDefault();
    if (!settleTarget || saving) return;
    setSaving(true);
    setFormError(null);
    try {
      const res = await fetch(`/api/expenses/${settleTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bankAccountId: settleBankId || null }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "No se pudo pagar el gasto.");
      setSettleTarget(null);
      setNotice("Gasto marcado como pagado.");
      setReload((n) => n + 1);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Error al pagar gasto.");
    } finally {
      setSaving(false);
    }
  }

  async function removeExpense(row: ExpenseRow) {
    if (!window.confirm(`¿Eliminar el gasto "${row.name}"?`)) return;
    try {
      const res = await fetch(`/api/expenses/${row.id}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "No se pudo eliminar el gasto.");
      }
      setNotice("Gasto eliminado.");
      setReload((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al eliminar el gasto.");
    }
  }

  const bankOptions = [
    { value: "", label: "No descontar de cuenta bancaria" },
    ...bankAccounts.map((a) => ({
      value: a.id,
      label: `${a.name} (${a.currency} · ${a.balance})`,
    })),
  ];

  return (
    <section aria-labelledby="expenses-title" className="financial-page">
      <header className="financial-heading">
        <div>
          <div className="financial-title">
            <CircleDollarSign aria-hidden="true" size={23} />
            <h1 id="expenses-title">Gastos fijos / variables</h1>
          </div>
          <p>Registra gastos operativos del período; impactan directamente en la utilidad neta.</p>
        </div>

        <div className="financial-filters">
          <div className="financial-filters-field">
            <span>Mes</span>
            <SearchableSelect
              ariaLabel="Mes de gastos"
              onChange={(val) => setMonth(Number(val))}
              options={MONTHS.map((name, idx) => ({ value: String(idx + 1), label: name }))}
              searchPlaceholder="Buscar mes..."
              value={String(month)}
            />
          </div>
          <div className="financial-filters-field">
            <span>Año</span>
            <SearchableSelect
              ariaLabel="Año de gastos"
              onChange={(val) => setYear(Number(val))}
              options={Array.from({ length: 6 }, (_, i) => ({
                value: String(currentYear - i),
                label: String(currentYear - i),
              }))}
              searchPlaceholder="Buscar año..."
              value={String(year)}
            />
          </div>
          <button
            aria-label="Actualizar gastos"
            className="financial-refresh"
            disabled={loading}
            onClick={() => setReload((n) => n + 1)}
            title="Actualizar"
            type="button"
          >
            <RefreshCw aria-hidden="true" className={loading ? "financial-spin" : ""} size={16} />
          </button>
          <button className="button-primary" onClick={openCreateModal} type="button">
            <Plus aria-hidden="true" size={16} />
            <span>Agregar gasto</span>
          </button>
        </div>
      </header>

      {notice && (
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
      {error && (
        <div className="notice" role="alert">
          <AlertCircle aria-hidden="true" size={16} />
          <span>{error}</span>
        </div>
      )}

      <div className="expenses-kpi-grid">
        <article className="financial-metric">
          <div className="financial-metric-label">
            <span>Gastos totales</span>
          </div>
          <strong className="financial-negative">{formatUsd(data?.summary.totalUsd ?? "0")}</strong>
        </article>
        <article className="financial-metric">
          <div className="financial-metric-label">
            <span>Gastos fijos</span>
          </div>
          <strong>{formatUsd(data?.summary.fixedUsd ?? "0")}</strong>
        </article>
        <article className="financial-metric">
          <div className="financial-metric-label">
            <span>Gastos variables</span>
          </div>
          <strong>{formatUsd(data?.summary.variableUsd ?? "0")}</strong>
        </article>
      </div>

      <label className="search-box" style={{ maxWidth: "360px" }}>
        <Search aria-hidden="true" size={17} />
        <input
          aria-label="Buscar gastos"
          onChange={(e) => setSearch(e.currentTarget.value)}
          placeholder="Buscar gasto por nombre o descripción…"
          type="search"
          value={search}
        />
      </label>

      <div className="customers-card">
        <div className="toolbar">
          <span className="pending-subhead">Gastos fijos</span>
        </div>
        <div className="table-scroll">
          <table className="customer-table">
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Monto</th>
                <th>Fecha de pago</th>
                <th>Próximo vencimiento</th>
                <th>Días restantes</th>
                <th>Estado</th>
                <th style={{ textAlign: "right" }}>Acción</th>
              </tr>
            </thead>
            <tbody>
              {loading && !data ? (
                <tr>
                  <td className="table-empty" colSpan={7}>Cargando gastos fijos…</td>
                </tr>
              ) : (data?.fixed.length ?? 0) === 0 ? (
                <tr>
                  <td className="table-empty" colSpan={7}>No hay gastos fijos en este mes.</td>
                </tr>
              ) : (
                data?.fixed.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.name}</strong>
                      {row.description && (
                        <div style={{ fontSize: "11.5px", color: "#7d7886" }}>{row.description}</div>
                      )}
                    </td>
                    <td><strong>{formatUsd(row.amountUsd)}</strong></td>
                    <td>{formatDate(row.expenseDate)}</td>
                    <td>{formatDate(row.dueDate)}</td>
                    <td>
                      {row.daysRemaining === null
                        ? "—"
                        : row.daysRemaining < 0
                          ? "Expirado"
                          : `${row.daysRemaining} días`}
                    </td>
                    <td>
                      <span className={`status-pill ${row.status === "PAID" ? "active" : "inactive"}`}>
                        {row.status === "PAID" ? "Pagado" : "Pendiente"}
                      </span>
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <div className="inventory-row-actions" style={{ justifyContent: "flex-end" }}>
                        {row.status === "PENDING" && (
                          <button
                            className="button-secondary"
                            onClick={() => {
                              setFormError(null);
                              setSettleBankId("");
                              setSettleTarget(row);
                            }}
                            style={{ minHeight: "30px", padding: "0 10px", fontSize: "12px" }}
                            type="button"
                          >
                            Pagar
                          </button>
                        )}
                        <button
                          aria-label={`Eliminar ${row.name}`}
                          className="icon-button"
                          onClick={() => void removeExpense(row)}
                          type="button"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="customers-card">
        <div className="toolbar">
          <span className="pending-subhead">Gastos variables</span>
        </div>
        <div className="table-scroll">
          <table className="customer-table">
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Pagado</th>
                <th>Por pagar</th>
                <th>Descripción</th>
                <th>Fecha</th>
                <th>Estado</th>
                <th style={{ textAlign: "right" }}>Acción</th>
              </tr>
            </thead>
            <tbody>
              {loading && !data ? (
                <tr>
                  <td className="table-empty" colSpan={7}>Cargando gastos variables…</td>
                </tr>
              ) : (data?.variable.length ?? 0) === 0 ? (
                <tr>
                  <td className="table-empty" colSpan={7}>No hay gastos variables en este mes.</td>
                </tr>
              ) : (
                data?.variable.map((row) => (
                  <tr key={row.id}>
                    <td><strong>{row.name}</strong></td>
                    <td>{formatUsd(row.paidUsd)}</td>
                    <td>{formatUsd(row.unpaidUsd)}</td>
                    <td>{row.description || "—"}</td>
                    <td>{formatDate(row.expenseDate)}</td>
                    <td>
                      <span className={`status-pill ${row.status === "PAID" ? "active" : "inactive"}`}>
                        {row.status === "PAID" ? "Pagado" : "Pendiente"}
                      </span>
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <div className="inventory-row-actions" style={{ justifyContent: "flex-end" }}>
                        {row.status === "PENDING" && (
                          <button
                            className="button-secondary"
                            onClick={() => {
                              setFormError(null);
                              setSettleBankId("");
                              setSettleTarget(row);
                            }}
                            style={{ minHeight: "30px", padding: "0 10px", fontSize: "12px" }}
                            type="button"
                          >
                            Pagar
                          </button>
                        )}
                        <button
                          aria-label={`Eliminar ${row.name}`}
                          className="icon-button"
                          onClick={() => void removeExpense(row)}
                          type="button"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {createOpen && (
        <div className="dialog-backdrop" onClick={() => setCreateOpen(false)}>
          <section
            aria-modal="true"
            className="dialog"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
          >
            <div className="dialog-header">
              <div>
                <h2>Agregar gasto</h2>
                <p>Registra un gasto fijo o variable en USD.</p>
              </div>
              <button
                aria-label="Cerrar"
                className="icon-button"
                onClick={() => setCreateOpen(false)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={submitExpense}>
              <div className="dialog-body form-grid">
                <div className="form-field">
                  <span className="inventory-sublabel">Tipo de gasto</span>
                  <SearchableSelect
                    ariaLabel="Tipo de gasto"
                    onChange={(val) => setForm((f) => ({ ...f, type: val as "FIXED" | "VARIABLE" }))}
                    options={[
                      { value: "VARIABLE", label: "Gasto variable" },
                      { value: "FIXED", label: "Gasto fijo" },
                    ]}
                    searchPlaceholder="Buscar tipo..."
                    value={form.type}
                  />
                </div>
                <div className="form-field">
                  <span className="inventory-sublabel">Estado</span>
                  <SearchableSelect
                    ariaLabel="Estado del gasto"
                    onChange={(val) => setForm((f) => ({ ...f, status: val as "PAID" | "PENDING" }))}
                    options={[
                      { value: "PAID", label: "Pagado" },
                      { value: "PENDING", label: "Pendiente por pagar" },
                    ]}
                    searchPlaceholder="Buscar estado..."
                    value={form.status}
                  />
                </div>
                <div className="form-field full">
                  <label>
                    Nombre / concepto
                    <input
                      maxLength={160}
                      onChange={(e) => setForm((f) => ({ ...f, name: e.currentTarget.value }))}
                      placeholder="Ej.: Alquiler, Internet, Comisión vendedor"
                      required
                      value={form.name}
                    />
                  </label>
                </div>
                <div className="form-field">
                  <label>
                    Monto (USD)
                    <input
                      min="0.01"
                      onChange={(e) => setForm((f) => ({ ...f, amountUsd: e.currentTarget.value }))}
                      placeholder="0.00"
                      required
                      step="0.01"
                      type="number"
                      value={form.amountUsd}
                    />
                  </label>
                </div>
                <div className="form-field">
                  <label>
                    Fecha del gasto
                    <input
                      onChange={(e) => setForm((f) => ({ ...f, expenseDate: e.currentTarget.value }))}
                      required
                      type="date"
                      value={form.expenseDate}
                    />
                  </label>
                </div>
                {(form.type === "FIXED" || form.status === "PENDING") && (
                  <div className="form-field full">
                    <label>
                      Próximo vencimiento (opcional)
                      <input
                        onChange={(e) => setForm((f) => ({ ...f, dueDate: e.currentTarget.value }))}
                        type="date"
                        value={form.dueDate}
                      />
                    </label>
                  </div>
                )}
                {form.status === "PAID" && (
                  <div className="form-field full">
                    <span className="inventory-sublabel">Cuenta bancaria (opcional)</span>
                    <SearchableSelect
                      ariaLabel="Cuenta bancaria para descontar gasto"
                      onChange={(val) => setForm((f) => ({ ...f, bankAccountId: val }))}
                      options={bankOptions}
                      searchPlaceholder="Buscar cuenta bancaria..."
                      value={form.bankAccountId}
                    />
                  </div>
                )}
                <div className="form-field full">
                  <label>
                    Descripción (opcional)
                    <input
                      maxLength={255}
                      onChange={(e) => setForm((f) => ({ ...f, description: e.currentTarget.value }))}
                      placeholder="Detalle adicional"
                      value={form.description}
                    />
                  </label>
                </div>
              </div>
              {formError && <p className="dialog-error" role="alert">{formError}</p>}
              <div className="dialog-actions">
                <button
                  className="button-secondary"
                  disabled={saving}
                  onClick={() => setCreateOpen(false)}
                  type="button"
                >
                  Cancelar
                </button>
                <button className="button-primary" disabled={saving} type="submit">
                  {saving ? "Guardando..." : "Guardar gasto"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {settleTarget && (
        <div className="dialog-backdrop" onClick={() => setSettleTarget(null)}>
          <section
            aria-modal="true"
            className="dialog"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
          >
            <div className="dialog-header">
              <div>
                <h2>Pagar gasto</h2>
                <p>
                  {settleTarget.name} · Saldo {formatUsd(settleTarget.unpaidUsd)}
                </p>
              </div>
              <button
                aria-label="Cerrar"
                className="icon-button"
                onClick={() => setSettleTarget(null)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={confirmSettle}>
              <div className="dialog-body form-grid">
                <div className="form-field full">
                  <span className="inventory-sublabel">Cuenta bancaria (opcional)</span>
                  <SearchableSelect
                    ariaLabel="Cuenta bancaria para pagar gasto"
                    onChange={setSettleBankId}
                    options={bankOptions}
                    searchPlaceholder="Buscar cuenta bancaria..."
                    value={settleBankId}
                  />
                </div>
              </div>
              {formError && <p className="dialog-error" role="alert">{formError}</p>}
              <div className="dialog-actions">
                <button
                  className="button-secondary"
                  disabled={saving}
                  onClick={() => setSettleTarget(null)}
                  type="button"
                >
                  Cancelar
                </button>
                <button className="button-primary" disabled={saving} type="submit">
                  {saving ? "Procesando..." : "Confirmar pago"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}
