"use client";

import {
  AlertCircle,
  ArrowLeft,
  ArrowLeftRight,
  Check,
  CircleHelp,
  CreditCard,
  Minus,
  Plus,
  Search,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

type AccountType = "CHECKING" | "SAVINGS" | "CASH" | "DIGITAL";
type Currency = "VES" | "USD";

type BankPaymentMethod = {
  id: string;
  name: string;
  commissionPct: string;
};

type BankAccount = {
  id: string;
  name: string;
  bankName: string;
  accountNumber: string | null;
  accountType: AccountType;
  currency: Currency;
  balance: string;
  equivalentUsd: string | null;
  active: boolean;
  movementsCount: number;
  paymentMethods: BankPaymentMethod[];
  createdAt: string;
};

type BankMovement = {
  id: string;
  accountName: string;
  currency: Currency;
  type: "IN" | "OUT" | "TRANSFER_IN" | "TRANSFER_OUT";
  amount: string;
  exchangeRate: string | null;
  commission: string;
  performedBy: string;
  reference: string | null;
  note: string | null;
  createdAt: string;
};

const OPERATION_LABEL: Record<BankMovement["type"], string> = {
  IN: "Ingreso",
  OUT: "Egreso",
  TRANSFER_IN: "Transferencia (Entrada)",
  TRANSFER_OUT: "Transferencia (Salida)",
};

const formatBalance = (amount: string | number, currency: Currency) => {
  const num = Number(amount);
  if (currency === "USD") {
    return `$${num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `${num.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Bs.`;
};

const formatUsd = (amount: string | number) =>
  `$${Number(amount).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString("es-VE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

export function BankAccountsModule() {
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [bcvRate, setBcvRate] = useState<string | null>(null);
  const [totalUsd, setTotalUsd] = useState("0.00");
  const [loading, setLoading] = useState(true);
  const [showHelp, setShowHelp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  // Vista detalle de una cuenta
  const [selectedAccount, setSelectedAccount] = useState<BankAccount | null>(null);
  const [movements, setMovements] = useState<BankMovement[]>([]);
  const [loadingMovements, setLoadingMovements] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [movementsToken, setMovementsToken] = useState(0);

  // Modal crear / editar cuenta
  const [accountModal, setAccountModal] = useState<BankAccount | "new" | null>(null);
  const [accountForm, setAccountForm] = useState({
    name: "",
    bankName: "",
    accountNumber: "",
    accountType: "CHECKING" as AccountType,
    currency: "VES" as Currency,
    initialBalance: "0",
  });
  const [savingAccount, setSavingAccount] = useState(false);

  // Modal nuevo método de pago
  const [methodModalOpen, setMethodModalOpen] = useState(false);
  const [methodForm, setMethodForm] = useState({
    bankAccountId: "",
    name: "",
    commissionPct: "0",
  });
  const [savingMethod, setSavingMethod] = useState(false);

  // Modal ingresar / retirar saldo
  const [balanceModal, setBalanceModal] = useState<"IN" | "OUT" | null>(null);
  const [balanceForm, setBalanceForm] = useState({
    accountId: "",
    amount: "",
    commission: "0",
    reference: "",
    note: "",
  });
  const [savingBalance, setSavingBalance] = useState(false);

  // Modal transferir entre cuentas
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferForm, setTransferForm] = useState({
    fromAccountId: "",
    toAccountId: "",
    amount: "",
    exchangeRate: "",
    note: "",
  });
  const [savingTransfer, setSavingTransfer] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/bank-accounts?status=active", {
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
        setBcvRate(data.bcvRate);
        setTotalUsd(data.totalUsd);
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
  }, [reloadToken]);

  useEffect(() => {
    if (!selectedAccount) return;
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (dateFrom) params.set("from", dateFrom);
    if (dateTo) params.set("to", dateTo);

    fetch(`/api/bank-accounts/${selectedAccount.id}/movements?${params.toString()}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "No se pudieron cargar los movimientos.");
        return data;
      })
      .then((data) => setMovements(data.movements ?? []))
      .catch(() => {
        if (!controller.signal.aborted) setMovements([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingMovements(false);
      });

    return () => controller.abort();
  }, [selectedAccount, dateFrom, dateTo, movementsToken]);

  const showSuccess = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const openAccountModal = (acc: BankAccount | "new") => {
    if (acc === "new") {
      setAccountForm({
        name: "",
        bankName: "",
        accountNumber: "",
        accountType: "CHECKING",
        currency: "VES",
        initialBalance: "0",
      });
    } else {
      setAccountForm({
        name: acc.name,
        bankName: acc.bankName,
        accountNumber: acc.accountNumber ?? "",
        accountType: acc.accountType,
        currency: acc.currency,
        initialBalance: acc.balance,
      });
    }
    setAccountModal(acc);
  };

  const submitAccount = async (e: FormEvent) => {
    e.preventDefault();
    if (savingAccount) return;
    setSavingAccount(true);
    setError(null);
    try {
      const isNew = accountModal === "new";
      const url = isNew ? "/api/bank-accounts" : `/api/bank-accounts/${(accountModal as BankAccount).id}`;
      const res = await fetch(url, {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isNew
            ? {
                name: accountForm.name,
                bankName: accountForm.bankName,
                accountNumber: accountForm.accountNumber || null,
                accountType: accountForm.accountType,
                currency: accountForm.currency,
                initialBalance: Number(accountForm.initialBalance || 0),
              }
            : {
                name: accountForm.name,
                bankName: accountForm.bankName,
                accountNumber: accountForm.accountNumber || null,
                accountType: accountForm.accountType,
              },
        ),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo guardar la cuenta.");
      if (!isNew && selectedAccount && selectedAccount.id === (accountModal as BankAccount).id) {
        setSelectedAccount({ ...selectedAccount, name: accountForm.name, bankName: accountForm.bankName });
      }
      setAccountModal(null);
      setReloadToken((n) => n + 1);
      showSuccess(isNew ? "Cuenta bancaria creada con éxito." : "Cuenta bancaria actualizada.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar cuenta.");
    } finally {
      setSavingAccount(false);
    }
  };

  const deleteSelectedAccount = async () => {
    if (!selectedAccount) return;
    if (!window.confirm(`¿Eliminar la cuenta "${selectedAccount.name}"?`)) return;
    try {
      const res = await fetch(`/api/bank-accounts/${selectedAccount.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo eliminar la cuenta.");
      setSelectedAccount(null);
      setReloadToken((n) => n + 1);
      showSuccess(data.deactivated ? "Cuenta desactivada." : "Cuenta eliminada.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al eliminar cuenta.");
    }
  };

  const submitMethod = async (e: FormEvent) => {
    e.preventDefault();
    if (savingMethod) return;
    setSavingMethod(true);
    setError(null);
    try {
      const res = await fetch("/api/bank-payment-methods", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bankAccountId: methodForm.bankAccountId,
          name: methodForm.name,
          commissionPct: Number(methodForm.commissionPct || 0),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo crear el método de pago.");
      setMethodModalOpen(false);
      setMethodForm({ bankAccountId: "", name: "", commissionPct: "0" });
      setReloadToken((n) => n + 1);
      showSuccess("Método de pago agregado.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al crear método de pago.");
    } finally {
      setSavingMethod(false);
    }
  };

  const submitBalance = async (e: FormEvent) => {
    e.preventDefault();
    if (!balanceModal || savingBalance) return;
    setSavingBalance(true);
    setError(null);
    try {
      const res = await fetch(`/api/bank-accounts/${balanceForm.accountId}/movements`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: balanceModal,
          amount: Number(balanceForm.amount),
          commission: Number(balanceForm.commission || 0),
          reference: balanceForm.reference || null,
          note: balanceForm.note || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo registrar el movimiento.");
      setBalanceModal(null);
      setBalanceForm({ accountId: "", amount: "", commission: "0", reference: "", note: "" });
      setReloadToken((n) => n + 1);
      if (selectedAccount) setMovementsToken((n) => n + 1);
      showSuccess(balanceModal === "IN" ? "Saldo ingresado correctamente." : "Saldo retirado correctamente.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al actualizar saldo.");
    } finally {
      setSavingBalance(false);
    }
  };

  const submitTransfer = async (e: FormEvent) => {
    e.preventDefault();
    if (savingTransfer) return;
    setSavingTransfer(true);
    setError(null);
    try {
      const res = await fetch("/api/bank-accounts/transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromAccountId: transferForm.fromAccountId,
          toAccountId: transferForm.toAccountId,
          amount: Number(transferForm.amount),
          exchangeRate: transferForm.exchangeRate ? Number(transferForm.exchangeRate) : null,
          note: transferForm.note || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo realizar la transferencia.");
      setTransferModalOpen(false);
      setTransferForm({ fromAccountId: "", toAccountId: "", amount: "", exchangeRate: "", note: "" });
      setReloadToken((n) => n + 1);
      showSuccess("Transferencia realizada con éxito.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al transferir.");
    } finally {
      setSavingTransfer(false);
    }
  };

  const fromAcc = accounts.find((a) => a.id === transferForm.fromAccountId);
  const toAcc = accounts.find((a) => a.id === transferForm.toAccountId);
  const crossCurrency = Boolean(fromAcc && toAcc && fromAcc.currency !== toAcc.currency);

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

      {selectedAccount ? (
        <>
          <button
            className="bank-back-link"
            onClick={() => {
              setSelectedAccount(null);
              setDateFrom("");
              setDateTo("");
            }}
            type="button"
          >
            <ArrowLeft size={14} /> Volver a cuentas bancarias
          </button>

          <div className="module-heading">
            <div className="module-title">
              <h1>{selectedAccount.name}</h1>
              <p style={{ margin: "0 0 0 8px" }}>Registros de entrada y salida de cuenta bancaria</p>
            </div>
            <div className="finance-top-actions">
              <button className="button-secondary" onClick={() => openAccountModal(selectedAccount)} type="button">
                Editar cuenta
              </button>
              <button className="button-primary" onClick={() => void deleteSelectedAccount()} type="button">
                <Trash2 size={14} /> Eliminar cuenta
              </button>
            </div>
          </div>

          <div className="bank-date-bar">
            <input aria-label="Desde" onChange={(e) => setDateFrom(e.target.value)} type="date" value={dateFrom} />
            <span>-</span>
            <input aria-label="Hasta" onChange={(e) => setDateTo(e.target.value)} type="date" value={dateTo} />
            <button
              aria-label="Filtrar movimientos"
              className="bank-date-search"
              onClick={() => {
                setLoadingMovements(true);
                setMovementsToken((n) => n + 1);
              }}
              type="button"
            >
              <Search size={15} />
            </button>
          </div>

          <div className="customers-card">
            <div className="table-scroll">
              <table className="customer-table">
                <thead>
                  <tr>
                    <th>Cuenta</th>
                    <th>Fecha de registro</th>
                    <th>Realizado por</th>
                    <th>Operación</th>
                    <th>Concepto</th>
                    <th>Tasa de cambio</th>
                    <th>Comisión</th>
                    <th>Monto</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingMovements ? (
                    <tr>
                      <td className="table-empty" colSpan={8}>Cargando registros...</td>
                    </tr>
                  ) : movements.length === 0 ? (
                    <tr>
                      <td className="table-empty" colSpan={8}>
                        No hay registros de entrada y salida para {selectedAccount.name}
                      </td>
                    </tr>
                  ) : (
                    movements.map((m) => (
                      <tr key={m.id}>
                        <td>{m.accountName}</td>
                        <td>{formatDateTime(m.createdAt)}</td>
                        <td>{m.performedBy}</td>
                        <td>
                          <span className={`status-pill ${m.type === "IN" || m.type === "TRANSFER_IN" ? "active" : "inactive"}`}>
                            {OPERATION_LABEL[m.type]}
                          </span>
                        </td>
                        <td>{m.note || m.reference || "—"}</td>
                        <td>{m.exchangeRate ? `${m.exchangeRate} Bs./$` : "—"}</td>
                        <td>{formatBalance(m.commission, m.currency)}</td>
                        <td><strong>{formatBalance(m.amount, m.currency)}</strong></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="table-footer">
              <span>{movements.length} de {movements.length} resultados encontrados</span>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="module-heading">
            <div>
              <div className="module-title">
                <CreditCard size={24} />
                <h1>CUENTAS BANCARIAS</h1>
              </div>
              <p>
                Lista de cuentas bancarias del comercio.{" "}
                <button className="pending-link-action" onClick={() => setShowHelp((v) => !v)} type="button">
                  <CircleHelp size={13} /> Ayuda
                </button>
              </p>
            </div>
            <div className="finance-top-actions">
              <button className="button-primary" onClick={() => openAccountModal("new")} type="button">
                <Plus size={15} /> Nueva cuenta
              </button>
              <button
                className="button-primary"
                disabled={accounts.length === 0}
                onClick={() => {
                  setMethodForm({ bankAccountId: accounts[0]?.id ?? "", name: "", commissionPct: "0" });
                  setMethodModalOpen(true);
                }}
                type="button"
              >
                <Plus size={15} /> Nuevo método de pago
              </button>
            </div>
          </div>

          {showHelp && (
            <div className="notice info" style={{ margin: "0 0 16px" }}>
              <CircleHelp size={16} />
              <span>
                Crea tus cuentas bancarias o cajas en USD o Bolívares y asígnales métodos de pago (Pago Móvil, Efectivo, POS, etc.).
                Los cobros y pagos registrados en Cuentas pendientes actualizarán sus saldos automáticamente.
              </span>
            </div>
          )}

          {error && (
            <div className="notice" style={{ margin: "0 0 16px" }} role="alert">
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          <div className="bank-actions-bar">
            <div className="bank-actions-left">
              <button
                className="button-pink"
                disabled={accounts.length < 2}
                onClick={() => {
                  setTransferForm({
                    fromAccountId: accounts[0]?.id ?? "",
                    toAccountId: accounts[1]?.id ?? "",
                    amount: "",
                    exchangeRate: bcvRate ?? "",
                    note: "",
                  });
                  setTransferModalOpen(true);
                }}
                type="button"
              >
                <ArrowLeftRight size={14} /> Transferir entre cuentas
              </button>
              <button
                className="button-secondary"
                disabled={accounts.length === 0}
                onClick={() => {
                  setBalanceForm({ accountId: accounts[0]?.id ?? "", amount: "", commission: "0", reference: "", note: "" });
                  setBalanceModal("OUT");
                }}
                type="button"
              >
                <Minus size={14} /> Retirar Saldo
              </button>
              <button
                className="button-secondary"
                disabled={accounts.length === 0}
                onClick={() => {
                  setBalanceForm({ accountId: accounts[0]?.id ?? "", amount: "", commission: "0", reference: "", note: "" });
                  setBalanceModal("IN");
                }}
                type="button"
              >
                <Plus size={14} /> Ingresar saldo
              </button>
            </div>
            <div className="inventory-summary-chip">
              <span>Total en cuentas:</span>
              <strong>{formatUsd(totalUsd)}</strong>
            </div>
          </div>

          {loading ? (
            <div className="customers-card">
              <p className="table-empty">Cargando cuentas bancarias...</p>
            </div>
          ) : accounts.length === 0 ? (
            <div className="customers-card">
              <div className="table-empty">
                No hay cuentas bancarias registradas. Haz clic en <strong>+ Nueva cuenta</strong> para comenzar.
              </div>
            </div>
          ) : (
            <div className="bank-cards-grid">
              {accounts.map((acc) => (
                <button
                  className="bank-card"
                  key={acc.id}
                  onClick={() => {
                    setLoadingMovements(true);
                    setSelectedAccount(acc);
                  }}
                  type="button"
                >
                  <div className="bank-card-header">
                    <Wallet size={17} />
                    <span>{acc.name}</span>
                  </div>
                  <div className="bank-card-balance">{formatBalance(acc.balance, acc.currency)}</div>
                  {acc.currency === "VES" && acc.equivalentUsd && (
                    <div className="bank-card-eq">({formatUsd(acc.equivalentUsd)})</div>
                  )}
                  <div className="bank-card-methods">
                    <span className="bank-card-methods-label">Métodos de pago:</span>
                    <div className="bank-card-pills">
                      {acc.paymentMethods.length > 0 ? (
                        acc.paymentMethods.map((pm) => (
                          <span className="bank-method-pill" key={pm.id}>{pm.name}</span>
                        ))
                      ) : (
                        <span className="bank-method-pill">Sin métodos asignados</span>
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {/* Modal: Nueva / Editar cuenta */}
      {accountModal && (
        <div className="dialog-backdrop">
          <section aria-modal="true" className="dialog" role="dialog">
            <div className="dialog-header">
              <div>
                <h2>{accountModal === "new" ? "Nueva cuenta bancaria" : "Editar cuenta bancaria"}</h2>
                <p>Configura el nombre, banco y moneda de la cuenta.</p>
              </div>
              <button className="icon-button" onClick={() => setAccountModal(null)} type="button">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={submitAccount}>
              <div className="dialog-body form-grid">
                <div className="form-field full">
                  <label>
                    Nombre de la cuenta
                    <input
                      maxLength={120}
                      placeholder="Ej.: Caja Efectivo, Cuenta Bolívares, Mercantil"
                      required
                      value={accountForm.name}
                      onChange={(e) => setAccountForm((f) => ({ ...f, name: e.target.value }))}
                    />
                  </label>
                </div>
                <div className="form-field">
                  <label>
                    Banco o plataforma
                    <input
                      maxLength={120}
                      placeholder="Ej.: Banesco, BNC, Caja"
                      required
                      value={accountForm.bankName}
                      onChange={(e) => setAccountForm((f) => ({ ...f, bankName: e.target.value }))}
                    />
                  </label>
                </div>
                <div className="form-field">
                  <label>
                    Tipo de cuenta
                    <select
                      value={accountForm.accountType}
                      onChange={(e) => setAccountForm((f) => ({ ...f, accountType: e.target.value as AccountType }))}
                    >
                      <option value="CHECKING">Corriente</option>
                      <option value="SAVINGS">Ahorro</option>
                      <option value="CASH">Caja / Efectivo</option>
                      <option value="DIGITAL">Digital / Zelle</option>
                    </select>
                  </label>
                </div>
                <div className="form-field full">
                  <label>
                    Número de cuenta (opcional)
                    <input
                      maxLength={60}
                      value={accountForm.accountNumber}
                      onChange={(e) => setAccountForm((f) => ({ ...f, accountNumber: e.target.value }))}
                    />
                  </label>
                </div>
                {accountModal === "new" && (
                  <>
                    <div className="form-field">
                      <label>
                        Moneda
                        <select
                          value={accountForm.currency}
                          onChange={(e) => setAccountForm((f) => ({ ...f, currency: e.target.value as Currency }))}
                        >
                          <option value="VES">Bolívares (VES)</option>
                          <option value="USD">Dólares (USD)</option>
                        </select>
                      </label>
                    </div>
                    <div className="form-field">
                      <label>
                        Saldo inicial
                        <input
                          min="0"
                          step="0.01"
                          type="number"
                          value={accountForm.initialBalance}
                          onChange={(e) => setAccountForm((f) => ({ ...f, initialBalance: e.target.value }))}
                        />
                      </label>
                    </div>
                  </>
                )}
              </div>
              <div className="dialog-actions">
                <button className="button-secondary" onClick={() => setAccountModal(null)} type="button">Cancelar</button>
                <button className="button-primary" disabled={savingAccount} type="submit">
                  {savingAccount ? "Guardando..." : accountModal === "new" ? "Crear cuenta" : "Guardar cambios"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* Modal: Nuevo método de pago */}
      {methodModalOpen && (
        <div className="dialog-backdrop">
          <section aria-modal="true" className="dialog" role="dialog">
            <div className="dialog-header">
              <div>
                <h2>Nuevo método de pago</h2>
                <p>Vincula un método de cobro o pago a una cuenta bancaria.</p>
              </div>
              <button className="icon-button" onClick={() => setMethodModalOpen(false)} type="button">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={submitMethod}>
              <div className="dialog-body form-grid">
                <div className="form-field full">
                  <label>
                    Nombre del método de pago
                    <input
                      maxLength={80}
                      placeholder="Ej.: Pago Móvil, POS, Efectivo Dólares, Zelle"
                      required
                      value={methodForm.name}
                      onChange={(e) => setMethodForm((f) => ({ ...f, name: e.target.value }))}
                    />
                  </label>
                </div>
                <div className="form-field">
                  <label>
                    Cuenta bancaria asociada
                    <select
                      required
                      value={methodForm.bankAccountId}
                      onChange={(e) => setMethodForm((f) => ({ ...f, bankAccountId: e.target.value }))}
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({a.currency})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="form-field">
                  <label>
                    Comisión (%)
                    <input
                      min="0"
                      max="100"
                      step="0.01"
                      type="number"
                      value={methodForm.commissionPct}
                      onChange={(e) => setMethodForm((f) => ({ ...f, commissionPct: e.target.value }))}
                    />
                  </label>
                </div>
              </div>
              <div className="dialog-actions">
                <button className="button-secondary" onClick={() => setMethodModalOpen(false)} type="button">Cancelar</button>
                <button className="button-primary" disabled={savingMethod} type="submit">
                  {savingMethod ? "Guardando..." : "Crear método"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* Modal: Ingresar / Retirar saldo */}
      {balanceModal && (
        <div className="dialog-backdrop">
          <section aria-modal="true" className="dialog" role="dialog">
            <div className="dialog-header">
              <div>
                <h2>{balanceModal === "IN" ? "Ingresar saldo" : "Retirar saldo"}</h2>
                <p>Registra una entrada o salida manual en la cuenta seleccionada.</p>
              </div>
              <button className="icon-button" onClick={() => setBalanceModal(null)} type="button">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={submitBalance}>
              <div className="dialog-body form-grid">
                <div className="form-field full">
                  <label>
                    Cuenta bancaria
                    <select
                      required
                      value={balanceForm.accountId}
                      onChange={(e) => setBalanceForm((f) => ({ ...f, accountId: e.target.value }))}
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({formatBalance(a.balance, a.currency)})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="form-field">
                  <label>
                    Monto
                    <input
                      min="0.01"
                      required
                      step="0.01"
                      type="number"
                      value={balanceForm.amount}
                      onChange={(e) => setBalanceForm((f) => ({ ...f, amount: e.target.value }))}
                    />
                  </label>
                </div>
                <div className="form-field">
                  <label>
                    Comisión (opcional)
                    <input
                      min="0"
                      step="0.01"
                      type="number"
                      value={balanceForm.commission}
                      onChange={(e) => setBalanceForm((f) => ({ ...f, commission: e.target.value }))}
                    />
                  </label>
                </div>
                <div className="form-field full">
                  <label>
                    Concepto / Nota
                    <input
                      maxLength={255}
                      placeholder="Motivo de la operación"
                      value={balanceForm.note}
                      onChange={(e) => setBalanceForm((f) => ({ ...f, note: e.target.value }))}
                    />
                  </label>
                </div>
              </div>
              <div className="dialog-actions">
                <button className="button-secondary" onClick={() => setBalanceModal(null)} type="button">Cancelar</button>
                <button className="button-primary" disabled={savingBalance} type="submit">
                  {savingBalance ? "Procesando..." : "Confirmar"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* Modal: Transferir entre cuentas */}
      {transferModalOpen && (
        <div className="dialog-backdrop">
          <section aria-modal="true" className="dialog" role="dialog">
            <div className="dialog-header">
              <div>
                <h2>Transferir entre cuentas</h2>
                <p>Mueve fondos entre tus cuentas bancarias o cajas.</p>
              </div>
              <button className="icon-button" onClick={() => setTransferModalOpen(false)} type="button">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={submitTransfer}>
              <div className="dialog-body form-grid">
                <div className="form-field">
                  <label>
                    Cuenta origen
                    <select
                      required
                      value={transferForm.fromAccountId}
                      onChange={(e) => setTransferForm((f) => ({ ...f, fromAccountId: e.target.value }))}
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({formatBalance(a.balance, a.currency)})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="form-field">
                  <label>
                    Cuenta destino
                    <select
                      required
                      value={transferForm.toAccountId}
                      onChange={(e) => setTransferForm((f) => ({ ...f, toAccountId: e.target.value }))}
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({a.currency})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="form-field">
                  <label>
                    Monto ({fromAcc?.currency ?? "USD"})
                    <input
                      min="0.01"
                      required
                      step="0.01"
                      type="number"
                      value={transferForm.amount}
                      onChange={(e) => setTransferForm((f) => ({ ...f, amount: e.target.value }))}
                    />
                  </label>
                </div>
                {crossCurrency && (
                  <div className="form-field">
                    <label>
                      Tasa de cambio (Bs./$)
                      <input
                        min="0.01"
                        required
                        step="0.0001"
                        type="number"
                        value={transferForm.exchangeRate}
                        onChange={(e) => setTransferForm((f) => ({ ...f, exchangeRate: e.target.value }))}
                      />
                    </label>
                  </div>
                )}
                <div className="form-field full">
                  <label>
                    Concepto (opcional)
                    <input
                      maxLength={255}
                      value={transferForm.note}
                      onChange={(e) => setTransferForm((f) => ({ ...f, note: e.target.value }))}
                    />
                  </label>
                </div>
              </div>
              <div className="dialog-actions">
                <button className="button-secondary" onClick={() => setTransferModalOpen(false)} type="button">Cancelar</button>
                <button className="button-primary" disabled={savingTransfer} type="submit">
                  {savingTransfer ? "Transfiriendo..." : "Confirmar transferencia"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}
