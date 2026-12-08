"use client";

import {
  AlertCircle,
  ArrowDownToLine,
  Check,
  ChevronDown,
  ChevronRight,
  Plus,
  Search,
  Wallet,
  X,
} from "lucide-react";
import { Fragment, useEffect, useMemo, useState, type FormEvent } from "react";

type PendingType = "PAYABLE" | "RECEIVABLE";
type Currency = "USD" | "VES";
type PaymentMethodType = "CASH" | "CARD" | "TRANSFER";

type BankMethodOption = {
  id: string;
  name: string;
  commissionPct: string;
  bankAccountId: string;
  bankAccountName: string;
  currency: Currency;
};

type AccountPayment = {
  id: string;
  paymentMethodName: string | null;
  method: PaymentMethodType;
  currency: Currency;
  amount: string;
  exchangeRate: string;
  amountUsd: string;
  amountBs: string;
  note: string | null;
  createdAt: string;
};

type PendingAccount = {
  id: string;
  number: number;
  type: PendingType;
  subjectKey: string;
  subjectLabel: string;
  status: "PENDING" | "PARTIAL" | "PAID";
  overdue: boolean;
  daysRemaining: number | null;
  totalUsd: string;
  totalBs: string;
  paidUsd: string;
  paidBs: string;
  balanceUsd: string;
  balanceBs: string;
  dueDate: string | null;
  note: string | null;
  createdAt: string;
  customer: { id: string; name: string; documentId: string | null; phone: string | null } | null;
  sale: { id: string; number: number; paymentCondition: string; createdAt: string } | null;
  payments: AccountPayment[];
};

type SubjectGroup = {
  key: string;
  label: string;
  accounts: PendingAccount[];
  count: number;
  totalBalanceUsd: number;
  minDays: number | null;
  anyOverdue: boolean;
};

type SettleLine = {
  selectedMethodKey: string;
  amountUsd: string;
};

type CustomerOption = { id: string; name: string; documentId: string | null };

const formatUsd = (v: string | number) =>
  `$${Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("es-VE", { day: "2-digit", month: "2-digit", year: "numeric" });

function formatRemaining(days: number | null, overdue: boolean) {
  if (overdue) return "Expirado";
  if (days === null) return "—";
  if (days === 0) return "Hoy";
  return `${days} días`;
}

export function PendingAccountsModule() {
  const [tab, setTab] = useState<PendingType>("RECEIVABLE");
  const [hideZero, setHideZero] = useState(true);
  const [q, setQ] = useState("");
  const [accounts, setAccounts] = useState<PendingAccount[]>([]);
  const [totalBalanceUsd, setTotalBalanceUsd] = useState("0.00");
  const [bcvRate, setBcvRate] = useState<string | null>(null);
  const [bankMethods, setBankMethods] = useState<BankMethodOption[]>([]);
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  // Modal Cobrar / Pagar (grupo o cuenta individual)
  const [settleModal, setSettleModal] = useState<{
    title: string;
    accountIds: string[];
    maxUsd: number;
  } | null>(null);
  const [settleLines, setSettleLines] = useState<SettleLine[]>([{ selectedMethodKey: "", amountUsd: "" }]);
  const [settleComment, setSettleComment] = useState("");
  const [savingSettle, setSavingSettle] = useState(false);

  // Modal Nueva cuenta por cobrar/pagar
  const [createOpen, setCreateOpen] = useState(false);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [createForm, setCreateForm] = useState({
    type: "RECEIVABLE" as PendingType,
    customerId: "",
    subjectName: "",
    totalUsd: "",
    dueDate: "",
    note: "",
  });
  const [savingCreate, setSavingCreate] = useState(false);

  // Modal Historial de una cuenta
  const [historyAccount, setHistoryAccount] = useState<PendingAccount | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      type: tab,
      hideZero: String(hideZero),
    });
    if (q.trim()) params.set("q", q.trim());

    fetch(`/api/pending-accounts?${params.toString()}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "No se pudieron cargar las cuentas.");
        return data;
      })
      .then((data) => {
        setAccounts(data.accounts);
        setTotalBalanceUsd(data.totalBalanceUsd);
        setBcvRate(data.bcvRate);
        setError(null);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Error cargando cuentas.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [tab, hideZero, q, reloadToken]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/bank-payment-methods", { cache: "no-store", signal: controller.signal })
      .then(async (res) => (res.ok ? res.json() : { methods: [] }))
      .then((data) => {
        if (!controller.signal.aborted) setBankMethods(data.methods ?? []);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [reloadToken]);

  const groups = useMemo<SubjectGroup[]>(() => {
    const map = new Map<string, SubjectGroup>();
    for (const acc of accounts) {
      const existing = map.get(acc.subjectKey);
      const bal = Number(acc.balanceUsd);
      if (!existing) {
        map.set(acc.subjectKey, {
          key: acc.subjectKey,
          label: acc.subjectLabel,
          accounts: [acc],
          count: 1,
          totalBalanceUsd: bal,
          minDays: acc.daysRemaining,
          anyOverdue: acc.overdue,
        });
      } else {
        existing.accounts.push(acc);
        existing.count += 1;
        existing.totalBalanceUsd += bal;
        existing.anyOverdue = existing.anyOverdue || acc.overdue;
        if (acc.daysRemaining !== null && (existing.minDays === null || acc.daysRemaining < existing.minDays)) {
          existing.minDays = acc.daysRemaining;
        }
      }
    }
    return [...map.values()];
  }, [accounts]);

  const methodOptions = useMemo(() => {
    const bankOpts = bankMethods.map((m) => ({
      key: `bank:${m.id}`,
      bankPaymentMethodId: m.id,
      label: m.name,
      currency: m.currency,
      method: (m.currency === "USD" ? "CASH" : "TRANSFER") as PaymentMethodType,
    }));
    if (bankOpts.length > 0) return bankOpts;
    return [
      { key: "fallback:usd", bankPaymentMethodId: null, label: "Efectivo Dólares", currency: "USD" as Currency, method: "CASH" as PaymentMethodType },
      { key: "fallback:ves", bankPaymentMethodId: null, label: "Bolívares", currency: "VES" as Currency, method: "TRANSFER" as PaymentMethodType },
    ];
  }, [bankMethods]);

  const showSuccess = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const openSettle = (subjectName: string, accountIds: string[], amountUsd: number) => {
    setSettleModal({
      title: `${tab === "RECEIVABLE" ? "Cobro" : "Pago"} de cuentas a ${subjectName}`,
      accountIds,
      maxUsd: amountUsd,
    });
    setSettleLines([{ selectedMethodKey: "", amountUsd: amountUsd.toFixed(2) }]);
    setSettleComment("");
  };

  const confirmSettle = async (e: FormEvent) => {
    e.preventDefault();
    if (!settleModal || savingSettle) return;
    setSavingSettle(true);
    setError(null);
    try {
      const payloadLines = settleLines.map((line) => {
        const opt = methodOptions.find((o) => o.key === line.selectedMethodKey);
        if (!opt) throw new Error("Selecciona el método de pago en todas las filas.");
        return {
          bankPaymentMethodId: opt.bankPaymentMethodId,
          method: opt.method,
          currency: opt.currency,
          amountUsd: Number(line.amountUsd),
        };
      });

      const res = await fetch("/api/pending-accounts/settle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountIds: settleModal.accountIds,
          payments: payloadLines,
          note: settleComment || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo procesar la operación.");
      setSettleModal(null);
      setReloadToken((n) => n + 1);
      showSuccess(tab === "RECEIVABLE" ? "Cuentas cobradas con éxito" : "Cuentas pagadas con éxito");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al procesar el pago.");
    } finally {
      setSavingSettle(false);
    }
  };

  const openCreateModal = async () => {
    setCreateForm({
      type: tab,
      customerId: "",
      subjectName: "",
      totalUsd: "",
      dueDate: "",
      note: "",
    });
    setCreateOpen(true);
    if (!customers.length) {
      const res = await fetch("/api/customers?status=active&pageSize=100").catch(() => null);
      if (res?.ok) {
        const data = await res.json();
        setCustomers(data.customers ?? []);
      }
    }
  };

  const submitCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (savingCreate) return;
    setSavingCreate(true);
    setError(null);
    try {
      const res = await fetch("/api/pending-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: createForm.type,
          customerId: createForm.type === "RECEIVABLE" ? createForm.customerId || null : null,
          subjectName: createForm.type === "PAYABLE" ? createForm.subjectName : null,
          totalUsd: Number(createForm.totalUsd),
          dueDate: createForm.dueDate || null,
          note: createForm.note || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo crear la cuenta.");
      setCreateOpen(false);
      setTab(createForm.type);
      setReloadToken((n) => n + 1);
      showSuccess("Cuenta pendiente agregada con éxito");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al crear la cuenta.");
    } finally {
      setSavingCreate(false);
    }
  };

  const downloadCsv = () => {
    const header = ["Cuenta", "Tipo", "Asunto", "Total USD", "Abonado USD", "Saldo USD", "Vencimiento", "Estado"];
    const rows = accounts.map((a) => [
      `#${a.number}`,
      a.type === "RECEIVABLE" ? "Por cobrar" : "Por pagar",
      a.subjectLabel,
      a.totalUsd,
      a.paidUsd,
      a.balanceUsd,
      a.dueDate ?? "",
      a.overdue ? "Expirado" : a.status,
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cuentas-${tab === "RECEIVABLE" ? "por-cobrar" : "por-pagar"}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const isReceivable = tab === "RECEIVABLE";
  const allLinesHaveMethod = settleLines.every((l) => l.selectedMethodKey !== "" && Number(l.amountUsd) > 0);

  return (
    <section className="customers-page">
      {toast && (
        <div className="pending-toast" role="status">
          <Check color="#30a457" size={18} />
          <div>
            <strong>Operación exitosa</strong>
            <span>{toast}</span>
          </div>
        </div>
      )}

      <div className="module-heading">
        <div className="module-title">
          <Wallet size={24} />
          <h1>CUENTAS PENDIENTES</h1>
        </div>
        <div className="finance-top-actions">
          <button className="button-secondary" onClick={downloadCsv} type="button">
            <ArrowDownToLine size={15} /> Descargar reporte
          </button>
          <button className="button-primary" onClick={() => void openCreateModal()} type="button">
            <Plus size={15} /> Agregar cuenta por cobrar/pagar
          </button>
        </div>
      </div>

      <div className="pending-tabs-row">
        <div className="pending-tabs" role="tablist">
          <button
            aria-selected={tab === "PAYABLE"}
            className={`pending-tab ${tab === "PAYABLE" ? "active" : ""}`}
            onClick={() => setTab("PAYABLE")}
            role="tab"
            type="button"
          >
            Cuentas por pagar
          </button>
          <button
            aria-selected={tab === "RECEIVABLE"}
            className={`pending-tab ${tab === "RECEIVABLE" ? "active" : ""}`}
            onClick={() => setTab("RECEIVABLE")}
            role="tab"
            type="button"
          >
            Cuentas por cobrar
          </button>
        </div>

        <label className="pending-toggle">
          <button
            aria-checked={hideZero}
            className={`pending-switch ${hideZero ? "on" : ""}`}
            onClick={() => setHideZero((v) => !v)}
            role="switch"
            type="button"
          />
          <span>Ocultar cuentas en cero</span>
        </label>
      </div>

      {error && (
        <div className="notice" style={{ margin: "0 0 14px" }} role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      <div className="customers-card">
        <div className="toolbar">
          <span className="pending-subhead">
            {isReceivable ? "Cuentas pendientes por cobrar" : "Cuentas pendientes por pagar"}
          </span>

          <div className="search-box">
            <Search size={15} />
            <input
              aria-label="Buscar cuentas"
              onChange={(e) => setQ(e.target.value)}
              placeholder="Búsqueda de texto completo..."
              type="search"
              value={q}
            />
          </div>

          <div className="inventory-summary-chip">
            <span>Total:</span>
            <strong>{formatUsd(totalBalanceUsd)}</strong>
          </div>
        </div>

        <div className="table-scroll">
          <table className="customer-table">
            <thead>
              <tr>
                <th>Asunto</th>
                <th>Cuentas pendientes</th>
                <th>{isReceivable ? "Por cobrar" : "Por pagar"}</th>
                <th>Días restantes</th>
                <th style={{ textAlign: "right" }}>{isReceivable ? "Cobro" : "Pago"}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td className="table-empty" colSpan={5}>Cargando cuentas pendientes...</td>
                </tr>
              ) : groups.length === 0 ? (
                <tr>
                  <td className="table-empty" colSpan={5}>
                    No hay {isReceivable ? "cuentas por cobrar" : "cuentas por pagar"} pendientes.
                  </td>
                </tr>
              ) : (
                groups.map((g) => {
                  const expanded = Boolean(expandedKeys[g.key]);
                  const openIds = g.accounts.filter((a) => a.status !== "PAID").map((a) => a.id);

                  return (
                    <Fragment key={g.key}>
                      <tr>
                        <td>
                          <button
                            className="pending-chevron"
                            onClick={() =>
                              setExpandedKeys((prev) => ({ ...prev, [g.key]: !prev[g.key] }))
                            }
                            type="button"
                          >
                            {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                            <span>{g.label}</span>
                          </button>
                        </td>
                        <td>{g.count}</td>
                        <td><strong>{formatUsd(g.totalBalanceUsd)}</strong></td>
                        <td className={g.anyOverdue ? "pending-expired" : ""}>
                          {formatRemaining(g.minDays, g.anyOverdue)}
                        </td>
                        <td style={{ textAlign: "right" }}>
                          {openIds.length > 0 ? (
                            <button
                              className="button-pink"
                              onClick={() => openSettle(g.label.replace(/^Cliente:\s*/, ""), openIds, g.totalBalanceUsd)}
                              type="button"
                            >
                              {isReceivable ? "Cobrar todo" : "Pagar todo"}
                            </button>
                          ) : (
                            <span className="status-pill active">Pagada</span>
                          )}
                        </td>
                      </tr>

                      {expanded && (
                        <tr className="pending-subrow">
                          <td colSpan={5} style={{ padding: "8px 24px 14px" }}>
                            <table className="pending-subtable">
                              <thead>
                                <tr>
                                  <th>Cuenta / Referencia</th>
                                  <th>Fecha</th>
                                  <th>Total</th>
                                  <th>Abonado</th>
                                  <th>Saldo</th>
                                  <th>Vencimiento</th>
                                  <th style={{ textAlign: "right" }}>Acciones</th>
                                </tr>
                              </thead>
                              <tbody>
                                {g.accounts.map((acc) => (
                                  <tr key={acc.id}>
                                    <td>
                                      <strong>#{acc.number}</strong>{" "}
                                      <span>{acc.sale ? `· Venta #${acc.sale.number} (Crédito)` : acc.note ? `· ${acc.note}` : ""}</span>
                                    </td>
                                    <td>{formatDate(acc.createdAt)}</td>
                                    <td>{formatUsd(acc.totalUsd)}</td>
                                    <td>{formatUsd(acc.paidUsd)}</td>
                                    <td><strong>{formatUsd(acc.balanceUsd)}</strong></td>
                                    <td className={acc.overdue ? "pending-expired" : ""}>
                                      {acc.dueDate ? formatDate(acc.dueDate) : "Sin fecha"}
                                    </td>
                                    <td style={{ textAlign: "right" }}>
                                      <button
                                        className="button-secondary"
                                        onClick={() => setHistoryAccount(acc)}
                                        style={{ marginRight: "6px", minHeight: "30px", padding: "0 10px", fontSize: "11px" }}
                                        type="button"
                                      >
                                        Historial ({acc.payments.length})
                                      </button>
                                      {acc.status !== "PAID" && (
                                        <button
                                          className="button-primary"
                                          onClick={() =>
                                            openSettle(
                                              `${g.label.replace(/^Cliente:\s*/, "")} (#${acc.number})`,
                                              [acc.id],
                                              Number(acc.balanceUsd),
                                            )
                                          }
                                          style={{ minHeight: "30px", padding: "0 12px", fontSize: "11px" }}
                                          type="button"
                                        >
                                          {isReceivable ? "Cobrar / Abonar" : "Pagar / Abonar"}
                                        </button>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="table-footer">
          <span>{groups.length > 0 ? `1 - ${groups.length} de ${groups.length} resultados` : "0 resultados"}</span>
        </div>
      </div>

      {/* Modal: Cobro / Pago de cuentas */}
      {settleModal && (
        <div className="dialog-backdrop">
          <section aria-modal="true" className="dialog wide" role="dialog">
            <div className="dialog-header">
              <h2>{settleModal.title}</h2>
              <button className="icon-button" onClick={() => setSettleModal(null)} type="button">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={confirmSettle}>
              <div className="dialog-body">
                {settleLines.map((line, idx) => {
                  const selectedOpt = methodOptions.find((o) => o.key === line.selectedMethodKey);
                  const isVes = selectedOpt?.currency === "VES";
                  const rateNum = Number(bcvRate ?? 0);
                  const bsEquivalent =
                    isVes && rateNum > 0 && Number(line.amountUsd) > 0
                      ? (Number(line.amountUsd) * rateNum).toFixed(2)
                      : "";

                  return (
                    <div
                      key={idx}
                      className="form-grid"
                      style={{
                        marginBottom: "14px",
                        paddingBottom: idx < settleLines.length - 1 ? "14px" : 0,
                        borderBottom: idx < settleLines.length - 1 ? "1px solid #f0eef3" : "none",
                      }}
                    >
                      <div className="form-field">
                        <label>
                          Método de pago
                          <select
                            required
                            value={line.selectedMethodKey}
                            onChange={(e) => {
                              const key = e.target.value;
                              setSettleLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, selectedMethodKey: key } : l)),
                              );
                            }}
                          >
                            <option value="">Seleccione...</option>
                            {methodOptions.map((opt) => (
                              <option key={opt.key} value={opt.key}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <div className="form-field">
                        <label>
                          Monto (USD)
                          <input
                            max={settleModal.maxUsd.toFixed(2)}
                            min="0.01"
                            required
                            step="0.01"
                            type="number"
                            value={line.amountUsd}
                            onChange={(e) => {
                              const amountUsd = e.target.value;
                              setSettleLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, amountUsd } : l)),
                              );
                            }}
                          />
                        </label>
                      </div>

                      {isVes && (
                        <>
                          <div className="form-field">
                            <label>
                              Tasa de cambio (Bs./$)
                              <input readOnly type="text" value={bcvRate ? Number(bcvRate).toFixed(2) : "—"} />
                            </label>
                          </div>
                          <div className="form-field">
                            <label>
                              Monto (BS)
                              <input readOnly type="text" value={bsEquivalent || "0.00"} />
                            </label>
                          </div>
                        </>
                      )}

                      {settleLines.length > 1 && (
                        <div className="form-field full">
                          <button
                            className="pending-link-action"
                            onClick={() => setSettleLines((prev) => prev.filter((_, i) => i !== idx))}
                            type="button"
                          >
                            Quitar método
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}

                <button
                  className="pending-link-action"
                  onClick={() => setSettleLines((prev) => [...prev, { selectedMethodKey: "", amountUsd: "" }])}
                  style={{ marginBottom: "14px" }}
                  type="button"
                >
                  + Agregar método de pago
                </button>

                <div className="form-field full">
                  <label>
                    Comentario (opcional):
                    <textarea
                      maxLength={500}
                      placeholder="Ingrese observaciones, referencias o detalles adicionales del cobro..."
                      value={settleComment}
                      onChange={(e) => setSettleComment(e.target.value)}
                    />
                  </label>
                  <small style={{ textAlign: "right", color: "#9894a0", fontSize: "10px" }}>
                    {settleComment.length}/500
                  </small>
                </div>
              </div>
              <div className="dialog-actions" style={{ justifyContent: "center" }}>
                <button
                  className="button-primary"
                  disabled={savingSettle || !allLinesHaveMethod}
                  type="submit"
                >
                  {savingSettle
                    ? "Procesando..."
                    : isReceivable
                      ? "Confirmar cobro"
                      : "Confirmar pago"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* Modal: Nueva cuenta por cobrar/pagar */}
      {createOpen && (
        <div className="dialog-backdrop">
          <section aria-modal="true" className="dialog" role="dialog">
            <div className="dialog-header">
              <div>
                <h2>Agregar cuenta por cobrar / pagar</h2>
                <p>Registra una cuenta pendiente manualmente.</p>
              </div>
              <button className="icon-button" onClick={() => setCreateOpen(false)} type="button">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={submitCreate}>
              <div className="dialog-body form-grid">
                <div className="form-field full">
                  <label>
                    Tipo de cuenta
                    <select
                      value={createForm.type}
                      onChange={(e) => setCreateForm((f) => ({ ...f, type: e.target.value as PendingType }))}
                    >
                      <option value="RECEIVABLE">Cuenta por cobrar (Cliente)</option>
                      <option value="PAYABLE">Cuenta por pagar (Proveedor / Personal)</option>
                    </select>
                  </label>
                </div>

                {createForm.type === "RECEIVABLE" ? (
                  <div className="form-field full">
                    <label>
                      Cliente
                      <select
                        required
                        value={createForm.customerId}
                        onChange={(e) => setCreateForm((f) => ({ ...f, customerId: e.target.value }))}
                      >
                        <option value="">Selecciona un cliente...</option>
                        {customers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} {c.documentId ? `(${c.documentId})` : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                ) : (
                  <div className="form-field full">
                    <label>
                      Proveedor / Asunto
                      <input
                        maxLength={160}
                        placeholder="Ej.: Proveedor: Santa Teresa"
                        required
                        value={createForm.subjectName}
                        onChange={(e) => setCreateForm((f) => ({ ...f, subjectName: e.target.value }))}
                      />
                    </label>
                  </div>
                )}

                <div className="form-field">
                  <label>
                    Monto (USD)
                    <input
                      min="0.01"
                      required
                      step="0.01"
                      type="number"
                      value={createForm.totalUsd}
                      onChange={(e) => setCreateForm((f) => ({ ...f, totalUsd: e.target.value }))}
                    />
                  </label>
                </div>
                <div className="form-field">
                  <label>
                    Fecha de vencimiento
                    <input
                      type="date"
                      value={createForm.dueDate}
                      onChange={(e) => setCreateForm((f) => ({ ...f, dueDate: e.target.value }))}
                    />
                  </label>
                </div>
                <div className="form-field full">
                  <label>
                    Nota / Concepto (opcional)
                    <input
                      maxLength={255}
                      value={createForm.note}
                      onChange={(e) => setCreateForm((f) => ({ ...f, note: e.target.value }))}
                    />
                  </label>
                </div>
              </div>
              <div className="dialog-actions">
                <button className="button-secondary" onClick={() => setCreateOpen(false)} type="button">Cancelar</button>
                <button className="button-primary" disabled={savingCreate} type="submit">
                  {savingCreate ? "Guardando..." : "Crear cuenta"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* Modal: Historial de abonos */}
      {historyAccount && (
        <div className="dialog-backdrop">
          <section aria-modal="true" className="dialog wide" role="dialog">
            <div className="dialog-header">
              <div>
                <h2>Historial · Cuenta #{historyAccount.number}</h2>
                <p>{historyAccount.subjectLabel}</p>
              </div>
              <button className="icon-button" onClick={() => setHistoryAccount(null)} type="button">
                <X size={18} />
              </button>
            </div>
            <div className="dialog-body">
              {historyAccount.payments.length === 0 ? (
                <p className="table-empty">Esta cuenta aún no tiene abonos registrados.</p>
              ) : (
                <div className="table-scroll">
                  <table className="pending-subtable">
                    <thead>
                      <tr>
                        <th>Fecha</th>
                        <th>Método</th>
                        <th>Monto</th>
                        <th>Equiv. USD</th>
                        <th>Comentario</th>
                      </tr>
                    </thead>
                    <tbody>
                      {historyAccount.payments.map((p) => (
                        <tr key={p.id}>
                          <td>{formatDate(p.createdAt)}</td>
                          <td>{p.paymentMethodName || p.method}</td>
                          <td>{p.currency === "USD" ? formatUsd(p.amount) : `Bs ${p.amount}`}</td>
                          <td>{formatUsd(p.amountUsd)}</td>
                          <td>{p.note || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div className="dialog-actions">
              <button className="button-primary" onClick={() => setHistoryAccount(null)} type="button">Cerrar</button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
