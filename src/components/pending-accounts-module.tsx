"use client";

import {
  AlertCircle,
  ArrowDownToLine,
  Check,
  ChevronDown,
  ChevronRight,
  MessageCircle,
  MessageSquareText,
  Plus,
  Search,
  UserRound,
  Wallet,
  X,
} from "lucide-react";
import { Fragment, useEffect, useMemo, useState, type FormEvent } from "react";
import { SearchableSelect } from "@/components/searchable-select";
import { ExchangeRateSelect } from "@/components/exchange-rate-select";
import { buildPendingAccountWhatsappMessage, buildWhatsappUrl } from "@/lib/whatsapp";
import {
  buildAnnualReportBuffer,
  countUndatedAccounts,
  getAvailableYears,
} from "@/lib/pending-accounts-excel";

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

type AccountFollowUp = {
  id: string;
  authorName: string | null;
  comment: string;
  channel: string;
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
  documentNumber: string | null;
  issueDate: string | null;
  dueDate: string | null;
  note: string | null;
  observations: string | null;
  createdAt: string;
  customer: { id: string; name: string; documentId: string | null; phone: string | null } | null;
  seller: { id: string; code: string | null; name: string; phone: string | null } | null;
  sale: { id: string; number: number; paymentCondition: string; createdAt: string } | null;
  payments: AccountPayment[];
  followUps: AccountFollowUp[];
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

const formatDateOnly = (ymd: string) => {
  const match = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  return formatDate(ymd);
};

function formatRemaining(days: number | null, overdue: boolean) {
  if (overdue) return "Expirado";
  if (days === null) return "—";
  if (days === 0) return "Hoy";
  return `${days} días`;
}

export function PendingAccountsModule() {
  const [tab, setTab] = useState<PendingType>("RECEIVABLE");
  const [hideZero, setHideZero] = useState(true);
  const [statusFilter, setStatusFilter] = useState<"PENDING" | "PAID" | "ALL">("PENDING");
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
    documentNumber: "",
    issueDate: "",
    dueDate: "",
    note: "",
    observations: "",
  });
  const [savingCreate, setSavingCreate] = useState(false);

  // Modal Historial de una cuenta
  const [historyAccount, setHistoryAccount] = useState<PendingAccount | null>(null);

  // Modal Seguimiento de una cuenta
  const [followUpAccount, setFollowUpAccount] = useState<PendingAccount | null>(null);
  const [followUpComment, setFollowUpComment] = useState("");
  const [savingFollowUp, setSavingFollowUp] = useState(false);

  // Modal Descargar reporte Excel
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportAccounts, setReportAccounts] = useState<PendingAccount[]>([]);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportYear, setReportYear] = useState<number>(0);
  const [reportIncludeAll, setReportIncludeAll] = useState(true);
  const [exportingReport, setExportingReport] = useState(false);

  // Modal Ver / Editar Cliente de la deuda
  const [customerModalId, setCustomerModalId] = useState<string | null>(null);
  const [customerLoading, setCustomerLoading] = useState(false);
  const [customerSaving, setCustomerSaving] = useState(false);
  const [customerError, setCustomerError] = useState<string | null>(null);
  const [customerStats, setCustomerStats] = useState<{
    ordersCount: number;
    totalSpentUsd: string;
    lastPurchaseAt: string | null;
  } | null>(null);
  const [customerForm, setCustomerForm] = useState({
    name: "",
    documentId: "",
    phone: "",
    email: "",
    address: "",
    active: true,
  });

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      type: tab,
      hideZero: String(hideZero),
      status: statusFilter,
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
  }, [tab, hideZero, statusFilter, q, reloadToken]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/bank-payment-methods", { cache: "no-store", signal: controller.signal })
      .then(async (res) => (res.ok ? res.json() : { methods: [] }))
      .then((data) => {
        if (!controller.signal.aborted) setBankMethods(data.methods ?? []);
      })
      .catch(() => { });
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

  const openCustomerModal = async (customerId: string) => {
    setCustomerModalId(customerId);
    setCustomerLoading(true);
    setCustomerError(null);
    setCustomerStats(null);
    try {
      const res = await fetch(`/api/customers/${customerId}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo cargar el cliente.");
      const c = data.customer;
      setCustomerForm({
        name: c.name ?? "",
        documentId: c.documentId ?? "",
        phone: c.phone ?? "",
        email: c.email ?? "",
        address: c.address ?? "",
        active: Boolean(c.active ?? true),
      });
      if (data.stats) {
        setCustomerStats({
          ordersCount: Number(data.stats.ordersCount ?? 0),
          totalSpentUsd: String(data.stats.totalSpentUsd ?? "0.00"),
          lastPurchaseAt: data.stats.lastPurchaseAt ?? null,
        });
      }
    } catch (err) {
      setCustomerError(err instanceof Error ? err.message : "No se pudo cargar el cliente.");
    } finally {
      setCustomerLoading(false);
    }
  };

  const saveCustomer = async (e: FormEvent) => {
    e.preventDefault();
    if (!customerModalId || customerSaving) return;
    setCustomerSaving(true);
    setCustomerError(null);
    try {
      const res = await fetch(`/api/customers/${customerModalId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(customerForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudieron guardar los datos del cliente.");
      setCustomerModalId(null);
      showSuccess("Datos del cliente actualizados");
      setReloadToken((t) => t + 1);
    } catch (err) {
      setCustomerError(err instanceof Error ? err.message : "Error al guardar el cliente.");
    } finally {
      setCustomerSaving(false);
    }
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
      documentNumber: "",
      issueDate: "",
      dueDate: "",
      note: "",
      observations: "",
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
          documentNumber: createForm.documentNumber || null,
          issueDate: createForm.issueDate || null,
          dueDate: createForm.dueDate || null,
          note: createForm.note || null,
          observations: createForm.observations || null,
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

  const openFollowUpModal = (acc: PendingAccount) => {
    setFollowUpAccount(acc);
    setFollowUpComment("");
    setError(null);
  };

  const submitFollowUp = async (channel: "NOTE" | "WHATSAPP", targetAccount?: PendingAccount) => {
    const account = targetAccount ?? followUpAccount;
    if (!account || savingFollowUp) return;
    const trimmed = targetAccount ? "" : followUpComment.trim();
    if (channel === "NOTE" && !trimmed) {
      setError("Escribe un comentario para registrar el seguimiento.");
      return;
    }

    if (channel === "WHATSAPP") {
      const msg = buildPendingAccountWhatsappMessage({
        customerName: account.subjectLabel,
        accountNumber: account.number,
        balanceUsd: account.balanceUsd,
        dueDate: account.dueDate,
        customComment: trimmed || null,
      });
      const waUrl = buildWhatsappUrl(account.customer?.phone, msg);
      if (!waUrl) {
        setError("El cliente no tiene un número de teléfono válido para WhatsApp.");
        return;
      }
      window.open(waUrl, "_blank", "noopener,noreferrer");
    }

    setSavingFollowUp(true);
    setError(null);
    try {
      const res = await fetch(`/api/pending-accounts/${account.id}/follow-ups`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          comment: trimmed || "Recordatorio de cobro enviado por WhatsApp",
          channel,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo registrar el seguimiento.");

      const createdFollowUp = data.followUp as AccountFollowUp;
      setFollowUpAccount((prev) =>
        prev && prev.id === account.id
          ? { ...prev, followUps: [createdFollowUp, ...prev.followUps] }
          : prev,
      );
      if (!targetAccount) {
        setFollowUpComment("");
      }
      setReloadToken((n) => n + 1);
      showSuccess(
        channel === "WHATSAPP"
          ? "WhatsApp abierto y seguimiento registrado"
          : "Comentario de seguimiento guardado",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar el seguimiento.");
    } finally {
      setSavingFollowUp(false);
    }
  };

  const fetchReportAccounts = async (includeAll: boolean) => {
    setReportLoading(true);
    try {
      const params = new URLSearchParams({
        type: tab,
        hideZero: includeAll ? "false" : String(hideZero),
        status: includeAll ? "ALL" : statusFilter,
      });
      if (!includeAll && q.trim()) params.set("q", q.trim());

      const res = await fetch(`/api/pending-accounts?${params.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudieron cargar las cuentas para el reporte.");

      const loaded = (data.accounts ?? []) as PendingAccount[];
      setReportAccounts(loaded);
      const years = getAvailableYears(loaded);
      const currentYear = new Date().getFullYear();
      const nextYears = years.length > 0 ? years : [currentYear];
      setReportYear((prev) => (prev && nextYears.includes(prev) ? prev : nextYears[0]));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error cargando datos del reporte.");
      setReportModalOpen(false);
    } finally {
      setReportLoading(false);
    }
  };

  const openReportModal = () => {
    setReportIncludeAll(true);
    setReportModalOpen(true);
    void fetchReportAccounts(true);
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const reportYears = useMemo(() => getAvailableYears(reportAccounts), [reportAccounts]);
  const reportUndatedCount = useMemo(() => countUndatedAccounts(reportAccounts), [reportAccounts]);

  const confirmDownloadExcel = async () => {
    setExportingReport(true);
    setError(null);
    try {
      const prefix = `cuentas-${tab === "RECEIVABLE" ? "por-cobrar" : "por-pagar"}`;
      const buffer = await buildAnnualReportBuffer(reportAccounts, { year: reportYear });
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      triggerBlobDownload(blob, `${prefix}-${reportYear}.xlsx`);
      setReportModalOpen(false);
      showSuccess("Reporte Excel generado");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo generar el reporte Excel.");
    } finally {
      setExportingReport(false);
    }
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
          <button className="button-secondary" onClick={openReportModal} type="button">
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
            onClick={() => {
              const next = !hideZero;
              setHideZero(next);
              setStatusFilter(next ? "PENDING" : "ALL");
            }}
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

          <div style={{ minWidth: "190px" }}>
            <SearchableSelect
              ariaLabel="Filtrar por estado"
              onChange={(val) => {
                const next = (val || "PENDING") as "PENDING" | "PAID" | "ALL";
                setStatusFilter(next);
                setHideZero(next === "PENDING");
              }}
              options={[
                { value: "PENDING", label: "Estado: Pendiente" },
                { value: "PAID", label: "Estado: Pagado" },
                { value: "ALL", label: "Estado: Todos" },
              ]}
              searchPlaceholder="Buscar estado..."
              value={statusFilter}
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
                {/*<th>Días restantes</th> */}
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
                        {/*<td className={g.anyOverdue ? "pending-expired" : ""}>
                          {formatRemaining(g.minDays, g.anyOverdue)}
                        </td>*/}
                        <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                          {(() => {
                            const groupCustomerId = g.accounts.find((a) => a.customer?.id)?.customer?.id;
                            return groupCustomerId ? (
                              <button
                                className="button-secondary"
                                onClick={() => void openCustomerModal(groupCustomerId)}
                                style={{ marginRight: "6px", minHeight: "32px", padding: "0 10px", fontSize: "12px" }}
                                type="button"
                              >
                                <UserRound size={14} /> Ver Cliente
                              </button>
                            ) : null;
                          })()}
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
                                  <th>Observaciones</th>
                                  <th style={{ textAlign: "right" }}>Acciones</th>
                                </tr>
                              </thead>
                              <tbody>
                                {g.accounts.map((acc) => (
                                  <tr key={acc.id}>
                                    <td>
                                      <strong>#{acc.number}</strong>{" "}
                                      <span>
                                        {acc.documentNumber
                                          ? `· Nota ${acc.documentNumber}`
                                          : acc.sale
                                            ? `· Venta #${acc.sale.number} (Crédito)`
                                            : acc.note && acc.note !== "Importado desde Excel (CxC)"
                                              ? `· ${acc.note}`
                                              : ""}
                                      </span>
                                    </td>
                                    <td>{acc.issueDate ? formatDateOnly(acc.issueDate) : "Sin fecha"}</td>
                                    <td>{formatUsd(acc.totalUsd)}</td>
                                    <td>{formatUsd(acc.paidUsd)}</td>
                                    <td><strong>{formatUsd(acc.balanceUsd)}</strong></td>
                                    <td className={acc.overdue ? "pending-expired" : ""}>
                                      {acc.dueDate ? formatDateOnly(acc.dueDate) : "Sin fecha"}
                                    </td>
                                    <td>{acc.observations || "—"}</td>
                                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                                      {(() => {
                                        const canWa = Boolean(buildWhatsappUrl(acc.customer?.phone, "test"));
                                        return (
                                          <button
                                            className="button-primary"
                                            disabled={!canWa || savingFollowUp}
                                            onClick={() => void submitFollowUp("WHATSAPP", acc)}
                                            style={{
                                              marginRight: "6px",
                                              minHeight: "30px",
                                              padding: "0 10px",
                                              fontSize: "11px",
                                              background: canWa ? "#25D366" : "#d8d5de",
                                              borderColor: canWa ? "#25D366" : "#d8d5de",
                                              color: canWa ? "#ffffff" : "#6c6775",
                                              cursor: canWa ? "pointer" : "not-allowed",
                                            }}
                                            title={
                                              canWa
                                                ? `Enviar WhatsApp a ${acc.customer?.phone}`
                                                : "El cliente no tiene teléfono registrado"
                                            }
                                            type="button"
                                          >
                                            <MessageCircle size={13} /> WhatsApp
                                          </button>
                                        );
                                      })()}
                                      <button
                                        className="button-secondary"
                                        onClick={() => openFollowUpModal(acc)}
                                        style={{ marginRight: "6px", minHeight: "30px", padding: "0 10px", fontSize: "11px" }}
                                        type="button"
                                      >
                                        <MessageSquareText size={13} /> Seguimiento ({acc.followUps.length})
                                      </button>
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
                        <span style={{ fontSize: "12px", fontWeight: 650, color: "#5e5966" }}>
                          Método de pago
                        </span>
                        <SearchableSelect
                          ariaLabel="Método de pago"
                          onChange={(key) => {
                            setSettleLines((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, selectedMethodKey: key } : l)),
                            );
                          }}
                          options={[
                            { value: "", label: "Seleccione..." },
                            ...methodOptions.map((opt) => ({ value: opt.key, label: opt.label })),
                          ]}
                          placeholder="Seleccione..."
                          required
                          searchPlaceholder="Buscar método..."
                          value={line.selectedMethodKey}
                        />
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
                              <ExchangeRateSelect
                                ariaLabel="Tasa de cambio (Bs./$)"
                                value={bcvRate ?? ""}
                                onChange={(val) => setBcvRate(val)}
                              />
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
                  <span style={{ fontSize: "12px", fontWeight: 650, color: "#5e5966" }}>
                    Tipo de cuenta
                  </span>
                  <SearchableSelect
                    ariaLabel="Tipo de cuenta"
                    onChange={(val) => setCreateForm((f) => ({ ...f, type: val as PendingType }))}
                    options={[
                      { value: "RECEIVABLE", label: "Cuenta por cobrar (Cliente)" },
                      { value: "PAYABLE", label: "Cuenta por pagar (Proveedor / Personal)" },
                    ]}
                    searchPlaceholder="Buscar tipo..."
                    value={createForm.type}
                  />
                </div>

                {createForm.type === "RECEIVABLE" ? (
                  <div className="form-field full">
                    <span style={{ fontSize: "12px", fontWeight: 650, color: "#5e5966" }}>
                      Cliente
                    </span>
                    <SearchableSelect
                      ariaLabel="Cliente"
                      onChange={(val) => setCreateForm((f) => ({ ...f, customerId: val }))}
                      options={[
                        { value: "", label: "Selecciona un cliente..." },
                        ...customers.map((c) => ({
                          value: c.id,
                          label: `${c.name}${c.documentId ? ` (${c.documentId})` : ""}`,
                        })),
                      ]}
                      placeholder="Selecciona un cliente..."
                      required
                      searchPlaceholder="Buscar por nombre o cédula..."
                      value={createForm.customerId}
                    />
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
                    Nº de nota / documento (opcional)
                    <input
                      maxLength={60}
                      placeholder="Ej.: 1-003500"
                      value={createForm.documentNumber}
                      onChange={(e) => setCreateForm((f) => ({ ...f, documentNumber: e.target.value }))}
                    />
                  </label>
                </div>
                <div className="form-field">
                  <label>
                    Fecha de emisión (opcional)
                    <input
                      type="date"
                      value={createForm.issueDate}
                      onChange={(e) => setCreateForm((f) => ({ ...f, issueDate: e.target.value }))}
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
                <div className="form-field full">
                  <label>
                    Observaciones (opcional)
                    <textarea
                      maxLength={500}
                      placeholder="Ingrese observaciones, referencias o detalles adicionales..."
                      value={createForm.observations}
                      onChange={(e) => setCreateForm((f) => ({ ...f, observations: e.target.value }))}
                    />
                  </label>
                  <small style={{ textAlign: "right", color: "#9894a0", fontSize: "10px" }}>
                    {createForm.observations.length}/500
                  </small>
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
                {historyAccount.observations && (
                  <p style={{ marginTop: "4px", fontSize: "12px", color: "#5e5966" }}>
                    <strong>Observaciones:</strong> {historyAccount.observations}
                  </p>
                )}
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

      {/* Modal: Seguimiento de cuenta (comentarios y WhatsApp) */}
      {followUpAccount && (() => {
        const customerPhone = followUpAccount.customer?.phone ?? null;
        const canWhatsapp = Boolean(buildWhatsappUrl(customerPhone, "test"));

        return (
          <div className="dialog-backdrop">
            <section aria-modal="true" className="dialog wide" role="dialog">
              <div className="dialog-header">
                <div>
                  <h2>Seguimiento · Cuenta #{followUpAccount.number}</h2>
                  <p>
                    {followUpAccount.subjectLabel} · Saldo: <strong>{formatUsd(followUpAccount.balanceUsd)}</strong>
                  </p>
                  <p style={{ marginTop: "4px", fontSize: "12px", color: "#5e5966" }}>
                    {customerPhone
                      ? `Teléfono registrado: ${customerPhone}`
                      : "Este cliente no tiene teléfono registrado."}
                  </p>
                </div>
                <button className="icon-button" onClick={() => setFollowUpAccount(null)} type="button">
                  <X size={18} />
                </button>
              </div>
              <div className="dialog-body">
                <div className="form-field full" style={{ marginBottom: "14px" }}>
                  <label>
                    Nuevo comentario / gestión de cobranza
                    <textarea
                      maxLength={1000}
                      placeholder="Registra llamadas, acuerdos de pago o mensajes enviados..."
                      value={followUpComment}
                      onChange={(e) => setFollowUpComment(e.target.value)}
                    />
                  </label>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "8px", gap: "8px", flexWrap: "wrap" }}>
                    <small style={{ color: "#9894a0", fontSize: "10px" }}>
                      {followUpComment.length}/1000
                    </small>
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                      <button
                        className="button-primary"
                        disabled={!canWhatsapp || savingFollowUp}
                        onClick={() => void submitFollowUp("WHATSAPP")}
                        style={{
                          background: canWhatsapp ? "#25D366" : "#d8d5de",
                          borderColor: canWhatsapp ? "#25D366" : "#d8d5de",
                          color: canWhatsapp ? "#ffffff" : "#6c6775",
                          cursor: canWhatsapp ? "pointer" : "not-allowed",
                        }}
                        title={
                          canWhatsapp
                            ? `Enviar WhatsApp a ${customerPhone}`
                            : "El cliente no tiene teléfono registrado"
                        }
                        type="button"
                      >
                        <MessageCircle size={15} />
                        {savingFollowUp ? "Enviando..." : "Enviar WhatsApp"}
                      </button>
                      <button
                        className="button-primary"
                        disabled={savingFollowUp || !followUpComment.trim()}
                        onClick={() => void submitFollowUp("NOTE")}
                        type="button"
                      >
                        {savingFollowUp ? "Guardando..." : "Guardar comentario"}
                      </button>
                    </div>
                  </div>
                </div>

                {followUpAccount.followUps.length === 0 ? (
                  <p className="table-empty">Esta cuenta aún no tiene comentarios de seguimiento.</p>
                ) : (
                  <div className="table-scroll">
                    <table className="pending-subtable">
                      <thead>
                        <tr>
                          <th>Fecha</th>
                          <th>Canal</th>
                          <th>Usuario</th>
                          <th>Comentario</th>
                        </tr>
                      </thead>
                      <tbody>
                        {followUpAccount.followUps.map((f) => (
                          <tr key={f.id}>
                            <td>{formatDate(f.createdAt)}</td>
                            <td>
                              <span className={`status-pill ${f.channel === "WHATSAPP" ? "active" : ""}`}>
                                {f.channel === "WHATSAPP" ? "WhatsApp" : "Nota"}
                              </span>
                            </td>
                            <td>{f.authorName || "Usuario"}</td>
                            <td>{f.comment}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
              <div className="dialog-actions">
                <button className="button-secondary" onClick={() => setFollowUpAccount(null)} type="button">
                  Cerrar
                </button>
              </div>
            </section>
          </div>
        );
      })()}

      {/* Modal: Ver / Editar Cliente de la deuda */}
      {customerModalId && (
        <div className="dialog-backdrop" onClick={() => !customerSaving && setCustomerModalId(null)}>
          <section
            aria-labelledby="pending-customer-title"
            aria-modal="true"
            className="dialog"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
          >
            <div className="dialog-header">
              <div>
                <h2 id="pending-customer-title">Datos del cliente</h2>
                <p>Consulta y actualiza la información del cliente asociado a esta deuda.</p>
              </div>
              <button
                aria-label="Cerrar"
                className="icon-button"
                disabled={customerSaving}
                onClick={() => setCustomerModalId(null)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>

            {customerLoading ? (
              <div className="dialog-body">
                <p className="table-empty">Cargando datos del cliente...</p>
              </div>
            ) : (
              <form onSubmit={saveCustomer}>
                <div className="dialog-body">
                  {customerStats && (
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: "12px",
                        marginBottom: "14px",
                        padding: "10px 12px",
                        borderRadius: "10px",
                        background: "#f8f7fb",
                        fontSize: "12px",
                      }}
                    >
                      <span>Órdenes: <strong>{customerStats.ordersCount}</strong></span>
                      <span>Total comprado: <strong>{formatUsd(customerStats.totalSpentUsd)}</strong></span>
                      <span>
                        Última compra:{" "}
                        <strong>
                          {customerStats.lastPurchaseAt ? formatDate(customerStats.lastPurchaseAt) : "Sin órdenes"}
                        </strong>
                      </span>
                    </div>
                  )}

                  <div className="form-grid">
                    <div className="form-field">
                      <label>
                        Nombre completo *
                        <input
                          maxLength={160}
                          onChange={(e) => {
                            const val = e.currentTarget.value;
                            setCustomerForm((f) => ({ ...f, name: val }));
                          }}
                          required
                          value={customerForm.name}
                        />
                      </label>
                    </div>
                    <div className="form-field">
                      <label>
                        Cédula / documento
                        <input
                          maxLength={32}
                          onChange={(e) => {
                            const val = e.currentTarget.value;
                            setCustomerForm((f) => ({ ...f, documentId: val }));
                          }}
                          value={customerForm.documentId}
                        />
                      </label>
                    </div>
                    <div className="form-field">
                      <label>
                        Teléfono
                        <input
                          maxLength={40}
                          onChange={(e) => {
                            const val = e.currentTarget.value;
                            setCustomerForm((f) => ({ ...f, phone: val }));
                          }}
                          value={customerForm.phone}
                        />
                      </label>
                    </div>
                    <div className="form-field">
                      <label>
                        Correo electrónico
                        <input
                          maxLength={191}
                          onChange={(e) => {
                            const val = e.currentTarget.value;
                            setCustomerForm((f) => ({ ...f, email: val }));
                          }}
                          type="email"
                          value={customerForm.email}
                        />
                      </label>
                    </div>
                    <div className="form-field full">
                      <label>
                        Dirección
                        <textarea
                          maxLength={255}
                          onChange={(e) => {
                            const val = e.currentTarget.value;
                            setCustomerForm((f) => ({ ...f, address: val }));
                          }}
                          value={customerForm.address}
                        />
                      </label>
                    </div>
                    <label className="form-check">
                      <input
                        checked={customerForm.active}
                        onChange={(e) => {
                          const checked = e.currentTarget.checked;
                          setCustomerForm((f) => ({ ...f, active: checked }));
                        }}
                        type="checkbox"
                      />
                      Cliente activo
                    </label>
                  </div>
                </div>

                {customerError && <p className="dialog-error" role="alert">{customerError}</p>}

                <div className="dialog-actions">
                  <button
                    className="button-secondary"
                    disabled={customerSaving}
                    onClick={() => setCustomerModalId(null)}
                    type="button"
                  >
                    Cerrar
                  </button>
                  <button className="button-primary" disabled={customerSaving} type="submit">
                    {customerSaving ? "Guardando..." : "Guardar cambios"}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}

      {/* Modal: Descargar reporte Excel */}
      {reportModalOpen && (
        <div className="dialog-backdrop">
          <section aria-modal="true" className="dialog" role="dialog">
            <div className="dialog-header">
              <h2>Descargar reporte Excel</h2>
              <button
                className="icon-button"
                disabled={exportingReport}
                onClick={() => setReportModalOpen(false)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>
            <div className="dialog-body">
              {reportLoading ? (
                <p style={{ color: "#6c6775", fontSize: "13px" }}>Cargando cuentas...</p>
              ) : (
                <div className="form-grid">
                  <div className="form-field full">
                    <label>
                      Año del reporte
                      <select
                        onChange={(e) => setReportYear(Number(e.currentTarget.value))}
                        value={reportYear}
                      >
                        {(reportYears.length > 0 ? reportYears : [reportYear || 2026]).map((yr) => (
                          <option key={yr} value={yr}>
                            {yr}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="form-field full">
                    <label className="form-check">
                      <input
                        checked={reportIncludeAll}
                        onChange={(e) => {
                          const checked = e.currentTarget.checked;
                          setReportIncludeAll(checked);
                          void fetchReportAccounts(checked);
                        }}
                        type="checkbox"
                      />
                      Incluir cuentas pagadas y pendientes (recomendado para el Resumen Anual)
                    </label>
                  </div>
                  <p style={{ gridColumn: "1 / -1", fontSize: "12px", color: "#6c6775", margin: 0 }}>
                    El archivo Excel incluye <strong>Resumen Anual</strong> y las hojas{" "}
                    <strong>Enero</strong> a <strong>Diciembre</strong> con la columna{" "}
                    <strong>Agente</strong>.
                    {reportUndatedCount > 0 && (
                      <>
                        {" "}
                        Las <strong>{reportUndatedCount}</strong> cuentas sin fecha registrada se
                        agruparán en la hoja <strong>Sin Fecha</strong> sin alterar Diciembre.
                      </>
                    )}
                  </p>
                </div>
              )}
            </div>
            <div className="dialog-actions">
              <button
                className="button-secondary"
                disabled={exportingReport}
                onClick={() => setReportModalOpen(false)}
                type="button"
              >
                Cancelar
              </button>
              <button
                className="button-primary"
                disabled={reportLoading || exportingReport || reportAccounts.length === 0}
                onClick={() => void confirmDownloadExcel()}
                type="button"
              >
                <ArrowDownToLine size={15} />{" "}
                {exportingReport ? "Generando..." : "Descargar Excel"}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
