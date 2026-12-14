"use client";

import {
  BarChart3,
  Bell,
  ChevronDown,
  ChevronRight,
  CircleDollarSign,
  CreditCard,
  Home,
  KeyRound,
  LogOut,
  Menu,
  Package,
  Pencil,
  ShoppingCart,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { refreshSession, setAccessToken, type SessionUser } from "@/lib/api";
import { PushLoginNotifier } from "@/components/push-login-notifier";

const AUTH_PAGES = new Set(["/login", "/registro", "/recuperar", "/restablecer"]);

const modules = [
  { id: "inicio", label: "Inicio", icon: Home, href: "/", ready: true },
  {
    id: "resumen-financiero",
    label: "Resumen financiero",
    icon: CircleDollarSign,
    href: "/resumen-financiero",
    ready: true,
    subItems: [
      { label: "Utilidad / Pérdida", href: "/resumen-financiero" },
      { label: "Gastos fijos / variables", href: "/gastos" },
      { label: "Reportes", href: "/reportes" },
    ],
  },
  {
    id: "ventas",
    label: "Ventas",
    icon: ShoppingCart,
    href: "/ventas",
    ready: true,
    subItems: [
      { label: "Nueva venta", href: "/ventas" },
      { label: "Registro de ventas", href: "/ventas/historial" },
    ],
  },
  { id: "clientes", label: "Clientes", icon: UsersRound, href: "/clientes", ready: true },
  {
    id: "cuentas-bancarias",
    label: "Cuentas",
    icon: CreditCard,
    href: "/cuentas-bancarias",
    ready: true,
    subItems: [
      { label: "Cuentas bancarias", href: "/cuentas-bancarias" },
      { label: "Cuentas pendientes", href: "/cuentas-pendientes" },
    ],
  },
  {
    id: "inventario",
    label: "Inventario",
    icon: Package,
    href: "/inventario",
    ready: true,
    subItems: [
      { label: "Inventario", href: "/inventario" },
      { label: "Recetas/Combos", href: "/inventario/recetas" },
      { label: "Servicios", href: "/inventario/servicios" },
      { label: "Registros", href: "/inventario/registros" },
      { label: "Historial de Traslados", href: "/inventario/traslados" },
    ],
  },
  { id: "estadisticas", label: "Estadísticas", icon: BarChart3, href: "/estadisticas", ready: true },
  { id: "notificaciones", label: "Notificaciones", icon: Bell, href: "/notificaciones", ready: true },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [openMenus, setOpenMenus] = useState<string[]>(() =>
    modules
      .filter((m) => m.subItems?.some((sub) => sub.href === pathname))
      .map((m) => m.id),
  );
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [accountModal, setAccountModal] = useState<"profile" | "password" | null>(null);
  const [profileForm, setProfileForm] = useState({ fullName: "", email: "" });
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [accountBusy, setAccountBusy] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [accountSuccess, setAccountSuccess] = useState<string | null>(null);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const isAuthPage = AUTH_PAGES.has(pathname) || pathname.startsWith("/superadmin");

  function toggleMenu(id: string) {
    setOpenMenus((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  useEffect(() => {
    if (!userMenuOpen) return;
    function handleOutside(event: MouseEvent) {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setUserMenuOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setUserMenuOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [userMenuOpen]);

  function openAccountModal(mode: "profile" | "password") {
    setUserMenuOpen(false);
    setAccountError(null);
    setAccountSuccess(null);
    if (mode === "profile" && user) {
      setProfileForm({ fullName: user.fullName, email: user.email });
    } else {
      setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    }
    setAccountModal(mode);
  }

  async function submitProfile(event: FormEvent) {
    event.preventDefault();
    if (accountBusy) return;
    setAccountBusy(true);
    setAccountError(null);
    setAccountSuccess(null);
    try {
      const response = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: profileForm.fullName,
          email: profileForm.email,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "No se pudo actualizar el perfil.");
      setUser((prev) =>
        prev ? { ...prev, fullName: data.user.fullName, email: data.user.email } : prev,
      );
      setAccountSuccess("Perfil actualizado correctamente.");
      window.setTimeout(() => setAccountModal(null), 900);
    } catch (err) {
      setAccountError(err instanceof Error ? err.message : "Error al actualizar perfil.");
    } finally {
      setAccountBusy(false);
    }
  }

  async function submitPassword(event: FormEvent) {
    event.preventDefault();
    if (accountBusy) return;
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setAccountError("Las contraseñas nuevas no coinciden.");
      return;
    }
    setAccountBusy(true);
    setAccountError(null);
    setAccountSuccess(null);
    try {
      const response = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: passwordForm.currentPassword,
          newPassword: passwordForm.newPassword,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "No se pudo cambiar la contraseña.");
      if (data.accessToken) setAccessToken(data.accessToken);
      if (data.user) setUser(data.user);
      setAccountSuccess("Contraseña actualizada correctamente.");
      window.setTimeout(() => setAccountModal(null), 900);
    } catch (err) {
      setAccountError(err instanceof Error ? err.message : "Error al cambiar contraseña.");
    } finally {
      setAccountBusy(false);
    }
  }

  useEffect(() => {
    if (isAuthPage) return;
    let cancelled = false;
    refreshSession()
      .then((session) => {
        if (cancelled) return;
        if (!session) {
          router.replace("/login");
          return;
        }
        setUser(session.user);
        setSessionReady(true);
      })
      .catch(() => {
        if (!cancelled) router.replace("/login");
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthPage, router]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    setAccessToken(null);
    setUser(null);
    setSessionReady(false);
    router.replace("/login");
  }

  if (isAuthPage) {
    return <>{children}</>;
  }

  if (!sessionReady) {
    return (
      <>
        <main className="flex min-h-screen items-center justify-center p-6 text-sm text-ink-2">
          Verificando sesión…
        </main>
        <div aria-hidden="true" hidden>
          {children}
        </div>
      </>
    );
  }

  return (
    <>
      <header className="app-header">
        <div className="header-left">
          <button
            aria-label={menuOpen ? "Cerrar menú de módulos" : "Abrir menú de módulos"}
            aria-expanded={menuOpen}
            className="icon-button"
            onClick={() => setMenuOpen((open) => !open)}
            type="button"
          >
            {menuOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
          <Link
            aria-label={user?.activeCompany ? `${user.activeCompany.name} - inicio` : "Nova Work - inicio"}
            className="brand-lockup"
            href="/"
          >
            {user?.activeCompany?.logoUrl ? (
              <span className="company-header-brand">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  alt={user.activeCompany.name}
                  className="company-header-logo"
                  src={user.activeCompany.logoUrl}
                />
                <span className="company-header-name">{user.activeCompany.name}</span>
              </span>
            ) : (
              <Image
                alt="Nova Work"
                className="brand-logo"
                height={447}
                priority
                src="/brand/logo/nova-principal.webp"
                width={1200}
              />
            )}
          </Link>
        </div>

        <div className="header-actions">
          <Link aria-label="Vender" className="header-action" href="/ventas">
            <ShoppingCart aria-hidden="true" size={15} />
            <span>Vender</span>
          </Link>
          <Link aria-label="Agregar gasto" className="header-action" href="/gastos?nuevo=1">
            <CircleDollarSign aria-hidden="true" size={15} />
            <span>Agregar gasto</span>
          </Link>
          <div className="user-menu-wrap" ref={userMenuRef}>
            <button
              aria-expanded={userMenuOpen}
              aria-haspopup="menu"
              aria-label={user ? `Usuario: ${user.fullName}` : "Perfil de usuario"}
              className="user-chip"
              onClick={() => setUserMenuOpen((open) => !open)}
              title={user ? `${user.fullName} (${user.email})` : "Perfil de usuario"}
              type="button"
            >
              <UserRound aria-hidden="true" size={19} />
            </button>

            {userMenuOpen && (
              <div className="user-popover" role="menu" aria-label="Opciones de usuario">
                <div className="user-popover-header">
                  <strong>{user?.fullName || "Usuario"}</strong>
                  <span>{user?.email || ""}</span>
                  {(user?.companyRoleName || user?.role) && (
                    <small>{user.companyRoleName ?? user.role}</small>
                  )}
                </div>
                <div className="user-popover-divider" />
                <button
                  className="user-popover-item"
                  onClick={() => openAccountModal("profile")}
                  role="menuitem"
                  type="button"
                >
                  <Pencil aria-hidden="true" size={15} />
                  <span>Editar perfil</span>
                </button>
                <button
                  className="user-popover-item"
                  onClick={() => openAccountModal("password")}
                  role="menuitem"
                  type="button"
                >
                  <KeyRound aria-hidden="true" size={15} />
                  <span>Cambiar contraseña</span>
                </button>
                <div className="user-popover-divider" />
                <button
                  className="user-popover-item danger"
                  onClick={() => {
                    setUserMenuOpen(false);
                    void logout();
                  }}
                  role="menuitem"
                  type="button"
                >
                  <LogOut aria-hidden="true" size={15} />
                  <span>Cerrar sesión</span>
                </button>
              </div>
            )}
          </div>
          <button
            aria-label="Cerrar sesión"
            className="icon-button"
            onClick={() => void logout()}
            title="Cerrar sesión"
            type="button"
          >
            <LogOut aria-hidden="true" size={18} />
          </button>
        </div>
      </header>

      {menuOpen && (
        <div className="nav-backdrop" onClick={() => setMenuOpen(false)}>
          <nav
            aria-label="Módulos"
            className="module-drawer"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="drawer-company-brand">
              {user?.activeCompany?.logoUrl && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  alt={user.activeCompany.name}
                  className="drawer-company-logo"
                  src={user.activeCompany.logoUrl}
                />
              )}
              <p className="drawer-heading">
                {user?.activeCompany ? user.activeCompany.name : "Módulos"}
              </p>
            </div>
            {modules
              .filter(
                (m) =>
                  m.id === "inicio" ||
                  !user?.allowedModules ||
                  user.allowedModules.includes(m.id) ||
                  (m.id === "notificaciones" && user.allowedModules.includes("cuentas-pendientes")),
              )
              .map(({ id, label, icon: Icon, href, ready, subItems }) => {
                if (subItems) {
                  const hasActiveSub = subItems.some((sub) => pathname === sub.href);
                  const isExpanded = openMenus.includes(id);
                  return (
                    <div className="drawer-group" key={id}>
                      <button
                        aria-expanded={isExpanded}
                        className={`drawer-link drawer-parent${!isExpanded && hasActiveSub ? " is-active-parent" : ""}`}
                        onClick={() => toggleMenu(id)}
                        type="button"
                      >
                        <span className="drawer-parent-label">
                          <Icon aria-hidden="true" size={18} />
                          {label}
                        </span>
                        {isExpanded ? (
                          <ChevronDown aria-hidden="true" size={16} />
                        ) : (
                          <ChevronRight aria-hidden="true" size={16} />
                        )}
                      </button>
                      {isExpanded && (
                        <div className="drawer-submenu">
                          {subItems.map((sub) => (
                            <Link
                              aria-current={pathname === sub.href ? "page" : undefined}
                              className="drawer-sublink"
                              href={sub.href}
                              key={sub.href}
                              onClick={() => setMenuOpen(false)}
                            >
                              {sub.label}
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                }
                return ready && href ? (
                  <Link
                    aria-current={pathname === href ? "page" : undefined}
                    className="drawer-link"
                    href={href}
                    key={label}
                    onClick={() => setMenuOpen(false)}
                  >
                    <Icon aria-hidden="true" size={18} />
                    {label}
                  </Link>
                ) : (
                  <div
                    aria-disabled="true"
                    className="drawer-disabled"
                    key={label}
                    title="Se habilitará al implementar su módulo"
                  >
                    <Icon aria-hidden="true" size={18} />
                    {label}
                  </div>
                );
              })}
          </nav>
        </div>
      )}

      <main className="app-main">
        {user && <PushLoginNotifier userId={user.id} />}
        {children}
      </main>

      {accountModal === "profile" && (
        <div className="dialog-backdrop" onClick={() => setAccountModal(null)}>
          <section
            aria-labelledby="edit-profile-title"
            aria-modal="true"
            className="dialog"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <div className="dialog-header">
              <div>
                <h2 id="edit-profile-title">Editar perfil</h2>
                <p>Actualiza tu nombre y correo de acceso.</p>
              </div>
              <button
                aria-label="Cerrar"
                className="icon-button"
                onClick={() => setAccountModal(null)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={submitProfile}>
              <div className="dialog-body form-grid">
                <div className="form-field full">
                  <label>
                    Nombre completo
                    <input
                      maxLength={100}
                      minLength={2}
                      onChange={(e) => setProfileForm((f) => ({ ...f, fullName: e.target.value }))}
                      required
                      value={profileForm.fullName}
                    />
                  </label>
                </div>
                <div className="form-field full">
                  <label>
                    Correo electrónico
                    <input
                      maxLength={191}
                      onChange={(e) => setProfileForm((f) => ({ ...f, email: e.target.value }))}
                      required
                      type="email"
                      value={profileForm.email}
                    />
                  </label>
                </div>
              </div>
              {accountError && <p className="dialog-error" role="alert">{accountError}</p>}
              {accountSuccess && <p className="dialog-success" role="status">{accountSuccess}</p>}
              <div className="dialog-actions">
                <button
                  className="button-secondary"
                  disabled={accountBusy}
                  onClick={() => setAccountModal(null)}
                  type="button"
                >
                  Cancelar
                </button>
                <button className="button-primary" disabled={accountBusy} type="submit">
                  {accountBusy ? "Guardando..." : "Guardar cambios"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {accountModal === "password" && (
        <div className="dialog-backdrop" onClick={() => setAccountModal(null)}>
          <section
            aria-labelledby="change-password-title"
            aria-modal="true"
            className="dialog"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <div className="dialog-header">
              <div>
                <h2 id="change-password-title">Cambiar contraseña</h2>
                <p>Ingresa tu contraseña actual y define una nueva.</p>
              </div>
              <button
                aria-label="Cerrar"
                className="icon-button"
                onClick={() => setAccountModal(null)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={submitPassword}>
              <div className="dialog-body form-grid">
                <div className="form-field full">
                  <label>
                    Contraseña actual
                    <input
                      autoComplete="current-password"
                      maxLength={200}
                      onChange={(e) =>
                        setPasswordForm((f) => ({ ...f, currentPassword: e.target.value }))
                      }
                      required
                      type="password"
                      value={passwordForm.currentPassword}
                    />
                  </label>
                </div>
                <div className="form-field full">
                  <label>
                    Nueva contraseña
                    <input
                      autoComplete="new-password"
                      maxLength={200}
                      minLength={8}
                      onChange={(e) =>
                        setPasswordForm((f) => ({ ...f, newPassword: e.target.value }))
                      }
                      required
                      type="password"
                      value={passwordForm.newPassword}
                    />
                  </label>
                </div>
                <div className="form-field full">
                  <label>
                    Confirmar nueva contraseña
                    <input
                      autoComplete="new-password"
                      maxLength={200}
                      minLength={8}
                      onChange={(e) =>
                        setPasswordForm((f) => ({ ...f, confirmPassword: e.target.value }))
                      }
                      required
                      type="password"
                      value={passwordForm.confirmPassword}
                    />
                  </label>
                </div>
              </div>
              {accountError && <p className="dialog-error" role="alert">{accountError}</p>}
              {accountSuccess && <p className="dialog-success" role="status">{accountSuccess}</p>}
              <div className="dialog-actions">
                <button
                  className="button-secondary"
                  disabled={accountBusy}
                  onClick={() => setAccountModal(null)}
                  type="button"
                >
                  Cancelar
                </button>
                <button className="button-primary" disabled={accountBusy} type="submit">
                  {accountBusy ? "Actualizando..." : "Actualizar contraseña"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
