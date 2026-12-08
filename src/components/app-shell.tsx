"use client";

import {
  BarChart3,
  CircleDollarSign,
  CreditCard,
  Menu,
  Package,
  ShoppingCart,
  UserRound,
  UsersRound,
  Wallet,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const modules = [
  { label: "Resumen financiero", icon: CircleDollarSign, href: "/resumen-financiero", ready: true },
  { label: "Ventas", icon: ShoppingCart, href: "/ventas", ready: true },
  { label: "Clientes", icon: UsersRound, href: "/clientes", ready: true },
  { label: "Cuentas bancarias", icon: CreditCard, href: "/cuentas-bancarias", ready: true },
  { label: "Cuentas pendientes", icon: Wallet, href: "/cuentas-pendientes", ready: true },
  { label: "Inventario", icon: Package, href: "/inventario", ready: true },
  { label: "Estadísticas", icon: BarChart3, href: "/estadisticas", ready: true },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();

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
          <Link aria-label="Nova Work - inicio" className="brand-lockup" href="/clientes">
            <Image
              alt="Nova Work"
              className="brand-logo"
              height={447}
              priority
              src="/brand/logo/nova-principal.webp"
              width={1200}
            />
          </Link>
        </div>

        <div className="header-actions">
          <Link aria-label="Vender" className="header-action" href="/ventas">
            <ShoppingCart aria-hidden="true" size={15} />
            <span>Vender</span>
          </Link>
          <button className="header-action" disabled title="Disponible con los módulos financieros">
            <CircleDollarSign aria-hidden="true" size={15} />
            <span>Agregar gasto</span>
          </button>
          <span aria-label="Perfil de usuario" className="user-chip">
            <UserRound aria-hidden="true" size={19} />
          </span>
        </div>
      </header>

      {menuOpen && (
        <div className="nav-backdrop" onClick={() => setMenuOpen(false)}>
          <nav
            aria-label="Módulos"
            className="module-drawer"
            onClick={(event) => event.stopPropagation()}
          >
            <p className="drawer-heading">Módulos</p>
            {modules.map(({ label, icon: Icon, href, ready }) =>
              ready && href ? (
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
              ),
            )}
          </nav>
        </div>
      )}

      <main className="app-main">{children}</main>
    </>
  );
}
