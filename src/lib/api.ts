// El JWT vive solo en memoria; tras recargar se recupera con la cookie httpOnly de refresh.
let accessToken: string | null = null;
let refreshing: Promise<string | null> | null = null;

export class ApiRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export type Role = "OWNER" | "ADMIN" | "MANAGER" | "ACCOUNTANT" | "CASHIER" | "VIEWER";

export type SessionUser = {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  activeCompany: {
    id: string;
    name: string;
    logoUrl: string | null;
    taxId: string | null;
    phone: string | null;
    email: string | null;
    address: string | null;
  } | null;
  companyRoleName: string | null;
  allowedModules: string[] | null;
};

async function callRefresh(): Promise<{ accessToken: string; user: SessionUser } | null> {
  const response = await fetch("/api/auth/refresh", { method: "POST" });
  return response.ok ? response.json() : null;
}

/**
 * El refresh token es de un solo uso. El bloqueo entre pestañas garantiza que cada
 * petición lea la cookie más reciente y no dispare la detección de reutilización.
 */
export async function refreshSession() {
  const run = () => callRefresh();
  const session = navigator.locks ? await navigator.locks.request("rm-refresh", run) : await run();
  accessToken = session?.accessToken ?? null;
  return session;
}

function refreshOnce(): Promise<string | null> {
  refreshing ??= refreshSession()
    .then((session) => session?.accessToken ?? null)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const send = () =>
    fetch(path, {
      ...rest,
      body: json === undefined ? rest.body : JSON.stringify(json),
      headers: {
        ...(json !== undefined && { "Content-Type": "application/json" }),
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
        ...rest.headers,
      },
    });

  let response = await send();
  if (response.status === 401 && !path.startsWith("/api/auth/") && (await refreshOnce())) {
    response = await send();
  }
  if (response.status === 401 && !path.startsWith("/api/auth/")) {
    window.location.href = "/login";
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new ApiRequestError(body?.error ?? "No se pudo completar la solicitud", response.status);
  return body as T;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Ocurrió un error";
}
