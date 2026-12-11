"use client";

import {
  AlertCircle,
  Building2,
  Check,
  CreditCard,
  ImagePlus,
  LogOut,
  Plus,
  Shield,
  Trash2,
  UsersRound,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Logo } from "@/components/logo";
import { SearchableSelect } from "@/components/searchable-select";
import { ALL_SIDEBAR_IDS, SIDEBAR_MODULES, type SidebarModuleId } from "@/lib/sidebar-modules";

type BankSummary = {
  id: string;
  name: string;
  bankName: string;
  currency: "USD" | "VES";
  balance: string;
  active: boolean;
};

type CompanyRow = {
  id: string;
  name: string;
  taxId: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  logoUrl: string | null;
  baseCurrency: "USD" | "VES";
  active: boolean;
  createdAt: string;
  usersCount: number;
  rolesCount: number;
  salesCount: number;
  pendingAccountsCount: number;
  bankAccounts: BankSummary[];
};

type DashboardMetrics = {
  totalCompanies: number;
  activeCompanies: number;
  totalUsers: number;
  totalBankAccounts: number;
  totalPendingAccounts: number;
  totalSales: number;
};

type CompanyRoleRow = {
  id: string;
  name: string;
  description: string | null;
  sidebarItems: SidebarModuleId[];
  isDefault: boolean;
  active: boolean;
  usersCount: number;
};

type CompanyUserRow = {
  membershipId: string;
  userId: string;
  fullName: string;
  email: string;
  systemRole: string;
  userActive: boolean;
  membershipActive: boolean;
  companyRoleId: string | null;
  companyRoleName: string | null;
  sidebarItems: SidebarModuleId[] | null;
};

const SYSTEM_ROLES = ["OWNER", "ADMIN", "MANAGER", "ACCOUNTANT", "CASHIER", "VIEWER"] as const;

const formatBalance = (amount: string, currency: "USD" | "VES") =>
  currency === "USD"
    ? `$${Number(amount).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : `Bs ${Number(amount).toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function SuperAdminConsole() {
  const router = useRouter();
  const [adminEmail, setAdminEmail] = useState("");
  const [tab, setTab] = useState<"dashboard" | "roles" | "users">("dashboard");
  const [metrics, setMetrics] = useState<DashboardMetrics>({
    totalCompanies: 0,
    activeCompanies: 0,
    totalUsers: 0,
    totalBankAccounts: 0,
    totalPendingAccounts: 0,
    totalSales: 0,
  });
  const [companies, setCompanies] = useState<CompanyRow[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState("");
  const [roles, setRoles] = useState<CompanyRoleRow[]>([]);
  const [companyUsers, setCompanyUsers] = useState<CompanyUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  // Modal empresa
  const [companyModal, setCompanyModal] = useState<CompanyRow | "new" | null>(null);
  const [companyForm, setCompanyForm] = useState({
    name: "",
    taxId: "",
    phone: "",
    email: "",
    address: "",
    logoUrl: "",
    baseCurrency: "USD" as "USD" | "VES",
    active: true,
  });
  const [savingCompany, setSavingCompany] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  // Modal rol
  const [roleModal, setRoleModal] = useState<CompanyRoleRow | "new" | null>(null);
  const [roleForm, setRoleForm] = useState({
    name: "",
    description: "",
    sidebarItems: [...ALL_SIDEBAR_IDS] as SidebarModuleId[],
    isDefault: false,
  });
  const [savingRole, setSavingRole] = useState(false);

  // Modal usuario de empresa
  const [userModal, setUserModal] = useState<CompanyUserRow | "new" | null>(null);
  const [userForm, setUserForm] = useState({
    fullName: "",
    email: "",
    password: "",
    role: "VIEWER",
    companyRoleId: "",
    active: true,
  });
  const [savingUser, setSavingUser] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/superadmin/auth/status", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        if (!data.authenticated) {
          router.replace("/superadmin/login");
          return;
        }
        setAdminEmail(data.superAdmin?.email ?? "");
      })
      .catch(() => {
        if (!cancelled) router.replace("/superadmin/login");
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/superadmin/dashboard", { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/superadmin/login");
          return null;
        }
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "No se pudo cargar el dashboard.");
        return data;
      })
      .then((data) => {
        if (!data) return;
        setMetrics(data.metrics);
        setCompanies(data.companies);
        setSelectedCompanyId((prev) => prev || data.companies[0]?.id || "");
        setError(null);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Error cargando dashboard.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [reloadToken, router]);

  useEffect(() => {
    if (!selectedCompanyId) return;
    const controller = new AbortController();

    Promise.all([
      fetch(`/api/superadmin/companies/${selectedCompanyId}/roles`, { cache: "no-store", signal: controller.signal }).then((r) => r.json()),
      fetch(`/api/superadmin/companies/${selectedCompanyId}/users`, { cache: "no-store", signal: controller.signal }).then((r) => r.json()),
    ])
      .then(([rolesData, usersData]) => {
        if (controller.signal.aborted) return;
        setRoles(rolesData.roles ?? []);
        setCompanyUsers(usersData.users ?? []);
      })
      .catch(() => { });

    return () => controller.abort();
  }, [selectedCompanyId, reloadToken]);

  const showSuccess = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  async function logout() {
    await fetch("/api/superadmin/auth/logout", { method: "POST" }).catch(() => null);
    router.replace("/superadmin/login");
  }

  const openCompanyModal = (c: CompanyRow | "new") => {
    if (c === "new") {
      setCompanyForm({ name: "", taxId: "", phone: "", email: "", address: "", logoUrl: "", baseCurrency: "USD", active: true });
    } else {
      setCompanyForm({
        name: c.name,
        taxId: c.taxId ?? "",
        phone: c.phone ?? "",
        email: c.email ?? "",
        address: c.address ?? "",
        logoUrl: c.logoUrl ?? "",
        baseCurrency: c.baseCurrency,
        active: c.active,
      });
    }
    setCompanyModal(c);
  };

  const handleLogoUpload = async (file: File) => {
    setUploadingLogo(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/superadmin/upload-logo", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo subir el logo.");
      setCompanyForm((f) => ({ ...f, logoUrl: data.url }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al subir el logo.");
    } finally {
      setUploadingLogo(false);
    }
  };

  const submitCompany = async (e: FormEvent) => {
    e.preventDefault();
    if (savingCompany) return;
    setSavingCompany(true);
    setError(null);
    try {
      const isNew = companyModal === "new";
      const url = isNew ? "/api/superadmin/companies" : `/api/superadmin/companies/${(companyModal as CompanyRow).id}`;
      const res = await fetch(url, {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: companyForm.name,
          taxId: companyForm.taxId || null,
          phone: companyForm.phone || null,
          email: companyForm.email || null,
          address: companyForm.address || null,
          logoUrl: companyForm.logoUrl || null,
          baseCurrency: companyForm.baseCurrency,
          ...(isNew ? {} : { active: companyForm.active }),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo guardar la empresa.");
      setCompanyModal(null);
      setReloadToken((n) => n + 1);
      showSuccess(isNew ? "Empresa creada con rol Administrador por defecto." : "Empresa actualizada.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar empresa.");
    } finally {
      setSavingCompany(false);
    }
  };

  const openRoleModal = (r: CompanyRoleRow | "new") => {
    if (r === "new") {
      setRoleForm({ name: "", description: "", sidebarItems: [...ALL_SIDEBAR_IDS], isDefault: false });
    } else {
      setRoleForm({
        name: r.name,
        description: r.description ?? "",
        sidebarItems: r.sidebarItems,
        isDefault: r.isDefault,
      });
    }
    setRoleModal(r);
  };

  const toggleSidebarItem = (id: SidebarModuleId) => {
    setRoleForm((prev) => ({
      ...prev,
      sidebarItems: prev.sidebarItems.includes(id)
        ? prev.sidebarItems.filter((x) => x !== id)
        : [...prev.sidebarItems, id],
    }));
  };

  const submitRole = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedCompanyId || savingRole) return;
    setSavingRole(true);
    setError(null);
    try {
      const isNew = roleModal === "new";
      const url = isNew
        ? `/api/superadmin/companies/${selectedCompanyId}/roles`
        : `/api/superadmin/companies/${selectedCompanyId}/roles/${(roleModal as CompanyRoleRow).id}`;
      const res = await fetch(url, {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: roleForm.name,
          description: roleForm.description || null,
          sidebarItems: roleForm.sidebarItems,
          isDefault: roleForm.isDefault,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo guardar el rol.");
      setRoleModal(null);
      setReloadToken((n) => n + 1);
      showSuccess(isNew ? "Rol creado para la compañía." : "Rol actualizado.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar rol.");
    } finally {
      setSavingRole(false);
    }
  };

  const deleteRole = async (r: CompanyRoleRow) => {
    if (!selectedCompanyId) return;
    if (!window.confirm(`¿Eliminar el rol "${r.name}"?`)) return;
    const res = await fetch(`/api/superadmin/companies/${selectedCompanyId}/roles/${r.id}`, { method: "DELETE" });
    if (res.ok) {
      setReloadToken((n) => n + 1);
      showSuccess("Rol eliminado.");
    }
  };

  const openUserModal = (u: CompanyUserRow | "new") => {
    if (u === "new") {
      setUserForm({
        fullName: "",
        email: "",
        password: "",
        role: "VIEWER",
        companyRoleId: roles[0]?.id ?? "",
        active: true,
      });
    } else {
      setUserForm({
        fullName: u.fullName,
        email: u.email,
        password: "",
        role: u.systemRole,
        companyRoleId: u.companyRoleId ?? "",
        active: u.membershipActive,
      });
    }
    setUserModal(u);
  };

  const submitUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedCompanyId || savingUser) return;
    setSavingUser(true);
    setError(null);
    try {
      const isNew = userModal === "new";
      const url = isNew
        ? `/api/superadmin/companies/${selectedCompanyId}/users`
        : `/api/superadmin/companies/${selectedCompanyId}/users/${(userModal as CompanyUserRow).userId}`;
      const res = await fetch(url, {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isNew
            ? {
              fullName: userForm.fullName,
              email: userForm.email,
              password: userForm.password || undefined,
              role: userForm.role,
              companyRoleId: userForm.companyRoleId || null,
            }
            : {
              role: userForm.role,
              companyRoleId: userForm.companyRoleId || null,
              active: userForm.active,
              ...(userForm.password ? { password: userForm.password } : {}),
            },
        ),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo guardar el usuario.");
      setUserModal(null);
      setReloadToken((n) => n + 1);
      showSuccess(isNew ? "Usuario asignado a la compañía." : "Usuario actualizado.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar usuario.");
    } finally {
      setSavingUser(false);
    }
  };

  const selectedCompany = companies.find((c) => c.id === selectedCompanyId) ?? null;

  return (
    <>
      <header className="app-header">
        <div className="header-left">
          <Logo height={34} />
          <span className="inventory-summary-chip">CONSOLA SUPERADMIN</span>
        </div>
        <div className="header-actions">
          <span style={{ fontSize: "12px", color: "#6e6a76" }}>{adminEmail}</span>
          <Link className="button-secondary" href="/clientes">
            Ir al sistema
          </Link>
          <button className="icon-button" onClick={() => void logout()} title="Cerrar sesión SuperAdmin" type="button">
            <LogOut size={18} />
          </button>
        </div>
      </header>

      <main className="app-main">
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
              <Shield size={24} />
              <h1>Consola SuperAdmin</h1>
            </div>
            <div className="finance-top-actions">
              <button className="button-primary" onClick={() => openCompanyModal("new")} type="button">
                <Plus size={15} /> Nueva empresa
              </button>
            </div>
          </div>

          <div className="pending-tabs-row">
            <div className="pending-tabs" role="tablist">
              <button
                className={`pending-tab ${tab === "dashboard" ? "active" : ""}`}
                onClick={() => setTab("dashboard")}
                type="button"
              >
                Dashboard de empresas
              </button>
              <button
                className={`pending-tab ${tab === "roles" ? "active" : ""}`}
                onClick={() => setTab("roles")}
                type="button"
              >
                Roles y Sidebar por compañía
              </button>
              <button
                className={`pending-tab ${tab === "users" ? "active" : ""}`}
                onClick={() => setTab("users")}
                type="button"
              >
                Usuarios por compañía
              </button>
            </div>

            {tab !== "dashboard" && companies.length > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", paddingBottom: "8px" }}>
                <span>Compañía:</span>
                <SearchableSelect
                  ariaLabel="Compañía"
                  onChange={setSelectedCompanyId}
                  options={companies.map((c) => ({ value: c.id, label: c.name }))}
                  searchPlaceholder="Buscar compañía..."
                  value={selectedCompanyId}
                />
              </div>
            )}
          </div>

          {error && (
            <div className="notice" style={{ margin: "0 0 16px" }} role="alert">
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          {tab === "dashboard" && (
            <>
              <div className="metric-grid" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
                <article className="metric-card total">
                  <div className="metric-label">
                    <Building2 size={16} /> Empresas
                  </div>
                  <div className="metric-value">{metrics.activeCompanies} / {metrics.totalCompanies}</div>
                </article>
                <article className="metric-card active">
                  <div className="metric-label">
                    <UsersRound size={16} /> Usuarios totales
                  </div>
                  <div className="metric-value">{metrics.totalUsers}</div>
                </article>
                <article className="metric-card total">
                  <div className="metric-label">
                    <CreditCard size={16} /> Cuentas bancarias
                  </div>
                  <div className="metric-value">{metrics.totalBankAccounts}</div>
                </article>
                <article className="metric-card inactive">
                  <div className="metric-label">Cuentas pendientes abiertas</div>
                  <div className="metric-value">{metrics.totalPendingAccounts}</div>
                </article>
              </div>

              <div className="customers-card">
                <div className="toolbar">
                  <span className="pending-subhead">Empresas, cuentas y usuarios asignados</span>
                </div>
                <div className="table-scroll">
                  <table className="customer-table">
                    <thead>
                      <tr>
                        <th>Empresa</th>
                        <th>Estado</th>
                        <th>Usuarios</th>
                        <th>Roles</th>
                        <th>Cuentas bancarias y saldos</th>
                        <th>Cuentas pendientes</th>
                        <th style={{ textAlign: "right" }}>Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loading ? (
                        <tr>
                          <td className="table-empty" colSpan={7}>Cargando empresas…</td>
                        </tr>
                      ) : companies.length === 0 ? (
                        <tr>
                          <td className="table-empty" colSpan={7}>No hay empresas registradas.</td>
                        </tr>
                      ) : (
                        companies.map((c) => (
                          <tr key={c.id}>
                            <td>
                              <div className="superadmin-company-cell">
                                {c.logoUrl ? (
                                  /* eslint-disable-next-line @next/next/no-img-element */
                                  <img
                                    alt={`Logo de ${c.name}`}
                                    className="superadmin-company-logo"
                                    src={c.logoUrl}
                                  />
                                ) : (
                                  <span className="superadmin-company-logo-fallback" aria-hidden="true">
                                    {c.name.slice(0, 2).toUpperCase()}
                                  </span>
                                )}
                                <div>
                                  <strong>{c.name}</strong>
                                  <div style={{ fontSize: "11px", color: "#8d8a97" }}>
                                    {c.taxId ? `${c.taxId} · ` : ""}Moneda: {c.baseCurrency}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td>
                              <span className={`status-pill ${c.active ? "active" : "inactive"}`}>
                                {c.active ? "Activa" : "Inactiva"}
                              </span>
                            </td>
                            <td><strong>{c.usersCount}</strong> usuarios</td>
                            <td>{c.rolesCount}</td>
                            <td style={{ whiteSpace: "normal", minWidth: "240px" }}>
                              {c.bankAccounts.length === 0 ? (
                                <span style={{ color: "#9894a0" }}>Sin cuentas registradas</span>
                              ) : (
                                <div className="bank-card-pills">
                                  {c.bankAccounts.map((b) => (
                                    <span className="bank-method-pill" key={b.id}>
                                      {b.name}: {formatBalance(b.balance, b.currency)}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td>{c.pendingAccountsCount} abiertas</td>
                            <td style={{ textAlign: "right" }}>
                              <button
                                className="button-secondary"
                                onClick={() => {
                                  setSelectedCompanyId(c.id);
                                  setTab("roles");
                                }}
                                style={{ marginRight: "6px", minHeight: "32px", padding: "0 10px" }}
                                type="button"
                              >
                                Roles
                              </button>
                              <button
                                className="button-secondary"
                                onClick={() => {
                                  setSelectedCompanyId(c.id);
                                  setTab("users");
                                }}
                                style={{ marginRight: "6px", minHeight: "32px", padding: "0 10px" }}
                                type="button"
                              >
                                Usuarios
                              </button>
                              <button
                                className="button-primary"
                                onClick={() => openCompanyModal(c)}
                                style={{ minHeight: "32px", padding: "0 10px" }}
                                type="button"
                              >
                                Editar
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {tab === "roles" && selectedCompany && (
            <div className="customers-card">
              <div className="toolbar">
                <span className="pending-subhead">Roles configurables · {selectedCompany.name}</span>
                <button className="button-primary" onClick={() => openRoleModal("new")} type="button">
                  <Plus size={14} /> Nuevo rol
                </button>
              </div>
              <div className="table-scroll">
                <table className="customer-table">
                  <thead>
                    <tr>
                      <th>Rol</th>
                      <th>Descripción</th>
                      <th>Items del Sidebar permitidos</th>
                      <th>Usuarios</th>
                      <th style={{ textAlign: "right" }}>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {roles.length === 0 ? (
                      <tr>
                        <td className="table-empty" colSpan={5}>No hay roles creados para esta compañía.</td>
                      </tr>
                    ) : (
                      roles.map((r) => (
                        <tr key={r.id}>
                          <td><strong>{r.name}</strong></td>
                          <td>{r.description || "—"}</td>
                          <td style={{ whiteSpace: "normal", minWidth: "280px" }}>
                            <div className="bank-card-pills">
                              {r.sidebarItems.map((itemId) => (
                                <span className="bank-method-pill" key={itemId}>
                                  {SIDEBAR_MODULES.find((m) => m.id === itemId)?.label ?? itemId}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td>{r.usersCount}</td>
                          <td style={{ textAlign: "right" }}>
                            <button
                              className="button-secondary"
                              onClick={() => openRoleModal(r)}
                              style={{ marginRight: "6px", minHeight: "32px", padding: "0 10px" }}
                              type="button"
                            >
                              Editar
                            </button>
                            <button
                              className="button-danger"
                              disabled={r.usersCount > 0}
                              onClick={() => void deleteRole(r)}
                              style={{ minHeight: "32px", padding: "0 10px" }}
                              type="button"
                            >
                              Eliminar
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "users" && selectedCompany && (
            <div className="customers-card">
              <div className="toolbar">
                <span className="pending-subhead">Usuarios asignados · {selectedCompany.name}</span>
                <button className="button-primary" onClick={() => openUserModal("new")} type="button">
                  <Plus size={14} /> Nuevo usuario en compañía
                </button>
              </div>
              <div className="table-scroll">
                <table className="customer-table">
                  <thead>
                    <tr>
                      <th>Nombre</th>
                      <th>Correo</th>
                      <th>Rol configurable (Sidebar)</th>
                      <th>Rol base</th>
                      <th>Estado</th>
                      <th style={{ textAlign: "right" }}>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {companyUsers.length === 0 ? (
                      <tr>
                        <td className="table-empty" colSpan={6}>No hay usuarios asignados a esta compañía.</td>
                      </tr>
                    ) : (
                      companyUsers.map((u) => (
                        <tr key={u.membershipId}>
                          <td><strong>{u.fullName}</strong></td>
                          <td>{u.email}</td>
                          <td>
                            <span className="bank-method-pill">
                              {u.companyRoleName ?? "Acceso completo (sin rol)"}
                            </span>
                          </td>
                          <td>{u.systemRole}</td>
                          <td>
                            <span className={`status-pill ${u.membershipActive && u.userActive ? "active" : "inactive"}`}>
                              {u.membershipActive && u.userActive ? "Activo" : "Inactivo"}
                            </span>
                          </td>
                          <td style={{ textAlign: "right" }}>
                            <button
                              className="button-secondary"
                              onClick={() => openUserModal(u)}
                              style={{ minHeight: "32px", padding: "0 10px" }}
                              type="button"
                            >
                              Editar rol / acceso
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Modal Empresa */}
      {companyModal && (
        <div className="dialog-backdrop">
          <section aria-modal="true" className="dialog" role="dialog">
            <div className="dialog-header">
              <h2>{companyModal === "new" ? "Nueva empresa" : "Editar empresa"}</h2>
              <button className="icon-button" onClick={() => setCompanyModal(null)} type="button">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={submitCompany}>
              <div className="dialog-body form-grid">
                <div className="form-field full">
                  <span style={{ fontSize: "12px", fontWeight: 650, color: "#5e5966" }}>
                    Logo de la empresa (opcional)
                  </span>
                  <div className="company-logo-uploader">
                    {companyForm.logoUrl ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        alt="Vista previa del logo"
                        className="company-logo-preview"
                        src={companyForm.logoUrl}
                      />
                    ) : (
                      <div className="company-logo-placeholder">
                        <Building2 size={22} />
                      </div>
                    )}
                    <div className="company-logo-controls">
                      <label className="button-secondary company-logo-upload-btn">
                        <ImagePlus size={15} />
                        <span>{uploadingLogo ? "Subiendo…" : companyForm.logoUrl ? "Cambiar logo" : "Adjuntar logo"}</span>
                        <input
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          disabled={uploadingLogo}
                          hidden
                          onChange={(e) => {
                            const file = e.currentTarget.files?.[0];
                            e.currentTarget.value = "";
                            if (file) void handleLogoUpload(file);
                          }}
                          type="file"
                        />
                      </label>
                      {companyForm.logoUrl && (
                        <button
                          className="button-secondary company-logo-remove-btn"
                          onClick={() => setCompanyForm((f) => ({ ...f, logoUrl: "" }))}
                          title="Quitar logo"
                          type="button"
                        >
                          <Trash2 size={14} />
                          <span>Quitar</span>
                        </button>
                      )}
                      <small>PNG, JPG, WEBP o SVG (máx. 2 MB)</small>
                    </div>
                  </div>
                </div>
                <div className="form-field full">
                  <label>
                    Nombre de la empresa
                    <input
                      required
                      maxLength={160}
                      value={companyForm.name}
                      onChange={(e) => setCompanyForm((f) => ({ ...f, name: e.target.value }))}
                    />
                  </label>
                </div>
                <div className="form-field">
                  <label>
                    RIF / NIT (opcional)
                    <input
                      maxLength={32}
                      value={companyForm.taxId}
                      onChange={(e) => setCompanyForm((f) => ({ ...f, taxId: e.target.value }))}
                    />
                  </label>
                </div>
                <div className="form-field">
                  <span style={{ fontSize: "12px", fontWeight: 650, color: "#5e5966" }}>
                    Moneda base
                  </span>
                  <SearchableSelect
                    ariaLabel="Moneda base"
                    onChange={(val) => setCompanyForm((f) => ({ ...f, baseCurrency: val as "USD" | "VES" }))}
                    options={[
                      { value: "USD", label: "USD ($)" },
                      { value: "VES", label: "VES (Bs.)" },
                    ]}
                    searchPlaceholder="Buscar moneda..."
                    value={companyForm.baseCurrency}
                  />
                </div>
                <div className="form-field">
                  <label>
                    Teléfono
                    <input
                      maxLength={40}
                      value={companyForm.phone}
                      onChange={(e) => setCompanyForm((f) => ({ ...f, phone: e.target.value }))}
                    />
                  </label>
                </div>
                <div className="form-field">
                  <label>
                    Correo
                    <input
                      type="email"
                      maxLength={191}
                      value={companyForm.email}
                      onChange={(e) => setCompanyForm((f) => ({ ...f, email: e.target.value }))}
                    />
                  </label>
                </div>
                {companyModal !== "new" && (
                  <label className="form-check full">
                    <input
                      type="checkbox"
                      checked={companyForm.active}
                      onChange={(e) => setCompanyForm((f) => ({ ...f, active: e.target.checked }))}
                    />
                    <span>Empresa activa</span>
                  </label>
                )}
              </div>
              <div className="dialog-actions">
                <button className="button-secondary" onClick={() => setCompanyModal(null)} type="button">Cancelar</button>
                <button className="button-primary" disabled={savingCompany} type="submit">
                  {savingCompany ? "Guardando…" : "Guardar"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* Modal Rol configurable */}
      {roleModal && (
        <div className="dialog-backdrop">
          <section aria-modal="true" className="dialog wide" role="dialog">
            <div className="dialog-header">
              <h2>{roleModal === "new" ? "Nuevo rol de compañía" : `Editar rol · ${roleModal.name}`}</h2>
              <button className="icon-button" onClick={() => setRoleModal(null)} type="button">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={submitRole}>
              <div className="dialog-body form-grid">
                <div className="form-field">
                  <label>
                    Nombre del rol
                    <input
                      required
                      maxLength={80}
                      placeholder="Ej.: Vendedor, Cajero, Contador"
                      value={roleForm.name}
                      onChange={(e) => setRoleForm((f) => ({ ...f, name: e.target.value }))}
                    />
                  </label>
                </div>
                <div className="form-field">
                  <label>
                    Descripción (opcional)
                    <input
                      maxLength={255}
                      value={roleForm.description}
                      onChange={(e) => setRoleForm((f) => ({ ...f, description: e.target.value }))}
                    />
                  </label>
                </div>
                <div className="role-modules-section">
                  <div className="role-modules-header">
                    <span className="role-modules-title">
                      Items del Sidebar habilitados para este rol
                    </span>
                    <span className="role-modules-count">
                      {roleForm.sidebarItems.length} de {SIDEBAR_MODULES.length} activos
                    </span>
                  </div>
                  <div className="role-modules-grid">
                    {SIDEBAR_MODULES.map((m) => {
                      const isChecked = roleForm.sidebarItems.includes(m.id);
                      return (
                        <label
                          className={`role-module-item${isChecked ? " is-checked" : ""}`}
                          key={m.id}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleSidebarItem(m.id)}
                          />
                          <span>{m.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
              <div className="dialog-actions">
                <button className="button-secondary" onClick={() => setRoleModal(null)} type="button">Cancelar</button>
                <button className="button-primary" disabled={savingRole || roleForm.sidebarItems.length === 0} type="submit">
                  {savingRole ? "Guardando…" : "Guardar rol"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* Modal Usuario de compañía */}
      {userModal && (
        <div className="dialog-backdrop">
          <section aria-modal="true" className="dialog" role="dialog">
            <div className="dialog-header">
              <h2>{userModal === "new" ? "Asignar / crear usuario" : `Editar usuario · ${userModal.fullName}`}</h2>
              <button className="icon-button" onClick={() => setUserModal(null)} type="button">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={submitUser}>
              <div className="dialog-body form-grid">
                {userModal === "new" && (
                  <>
                    <div className="form-field full">
                      <label>
                        Nombre completo
                        <input
                          required
                          maxLength={100}
                          value={userForm.fullName}
                          onChange={(e) => setUserForm((f) => ({ ...f, fullName: e.target.value }))}
                        />
                      </label>
                    </div>
                    <div className="form-field full">
                      <label>
                        Correo
                        <input
                          required
                          type="email"
                          maxLength={191}
                          value={userForm.email}
                          onChange={(e) => setUserForm((f) => ({ ...f, email: e.target.value }))}
                        />
                      </label>
                    </div>
                  </>
                )}
                <div className="form-field">
                  <span style={{ fontSize: "12px", fontWeight: 650, color: "#5e5966" }}>
                    Rol de compañía (Sidebar)
                  </span>
                  <SearchableSelect
                    ariaLabel="Rol de compañía (Sidebar)"
                    onChange={(val) => setUserForm((f) => ({ ...f, companyRoleId: val }))}
                    options={[
                      { value: "", label: "Acceso completo (sin rol)" },
                      ...roles.map((r) => ({ value: r.id, label: r.name })),
                    ]}
                    searchPlaceholder="Buscar rol..."
                    value={userForm.companyRoleId}
                  />
                </div>
                <div className="form-field">
                  <span style={{ fontSize: "12px", fontWeight: 650, color: "#5e5966" }}>
                    Rol base del sistema
                  </span>
                  <SearchableSelect
                    ariaLabel="Rol base del sistema"
                    onChange={(val) => setUserForm((f) => ({ ...f, role: val }))}
                    options={SYSTEM_ROLES.map((r) => ({ value: r, label: r }))}
                    searchPlaceholder="Buscar rol base..."
                    value={userForm.role}
                  />
                </div>
                <div className="form-field full">
                  <label>
                    {userModal === "new" ? "Contraseña (mín. 8 caracteres si es nuevo)" : "Nueva contraseña (opcional)"}
                    <input
                      type="password"
                      minLength={8}
                      required={userModal === "new"}
                      value={userForm.password}
                      onChange={(e) => setUserForm((f) => ({ ...f, password: e.target.value }))}
                    />
                  </label>
                </div>
                {userModal !== "new" && (
                  <label className="form-check full">
                    <input
                      type="checkbox"
                      checked={userForm.active}
                      onChange={(e) => setUserForm((f) => ({ ...f, active: e.target.checked }))}
                    />
                    <span>Usuario activo en esta empresa</span>
                  </label>
                )}
              </div>
              <div className="dialog-actions">
                <button className="button-secondary" onClick={() => setUserModal(null)} type="button">Cancelar</button>
                <button className="button-primary" disabled={savingUser} type="submit">
                  {savingUser ? "Guardando…" : "Guardar"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
