// Catálogo único de módulos del sidebar configurable por rol de compañía.
export const SIDEBAR_MODULES = [
  { id: "resumen-financiero", label: "Resumen financiero", href: "/resumen-financiero" },
  { id: "ventas", label: "Ventas", href: "/ventas" },
  { id: "clientes", label: "Clientes", href: "/clientes" },
  { id: "cuentas-bancarias", label: "Cuentas bancarias", href: "/cuentas-bancarias" },
  { id: "cuentas-pendientes", label: "Cuentas pendientes", href: "/cuentas-pendientes" },
  { id: "notificaciones", label: "Notificaciones", href: "/notificaciones" },
  { id: "inventario", label: "Inventario", href: "/inventario" },
  { id: "estadisticas", label: "Estadísticas", href: "/estadisticas" },
] as const;

export type SidebarModuleId = (typeof SIDEBAR_MODULES)[number]["id"];
export const ALL_SIDEBAR_IDS: SidebarModuleId[] = SIDEBAR_MODULES.map((m) => m.id);
const VALID_SET = new Set<string>(ALL_SIDEBAR_IDS);

export function parseSidebarItems(raw: string | null | undefined): SidebarModuleId[] {
  if (!raw) return [...ALL_SIDEBAR_IDS];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...ALL_SIDEBAR_IDS];
    return parsed.filter((item): item is SidebarModuleId => typeof item === "string" && VALID_SET.has(item));
  } catch {
    return [...ALL_SIDEBAR_IDS];
  }
}
