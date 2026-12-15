import { NextResponse, type NextRequest } from "next/server";
import { bearerToken, verifyAccessToken } from "@/lib/jwt";

const PUBLIC_PAGES = new Set(["/login", "/registro", "/recuperar", "/restablecer", "/superadmin/login"]);
const REFRESH_COOKIE = "rm_refresh";
const SA_COOKIE = "sa_session";

function isStaticPath(pathname: string) {
  return (
    pathname.startsWith("/_next/") ||
    pathname.startsWith("/brand/") ||
    pathname === "/favicon.ico" ||
    /\.(?:png|jpg|jpeg|webp|svg|ico|css|js|map)$/i.test(pathname)
  );
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isStaticPath(pathname)) {
    return NextResponse.next();
  }

  // Consola SuperAdmin (API y páginas separadas del sistema normal)
  if (pathname.startsWith("/api/superadmin/auth/")) {
    return NextResponse.next();
  }
  if (pathname.startsWith("/api/superadmin/")) {
    if (!request.cookies.get(SA_COOKIE)?.value) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
    return NextResponse.next();
  }
  if (pathname.startsWith("/superadmin")) {
    if (pathname === "/superadmin/login") {
      return NextResponse.next();
    }
    if (!request.cookies.get(SA_COOKIE)?.value) {
      return NextResponse.redirect(new URL("/superadmin/login", request.url));
    }
    return NextResponse.next();
  }

  // Endpoints de autenticación públicos del sistema y cron jobs (validan su propio secreto)
  if (pathname.startsWith("/api/auth/") || pathname.startsWith("/api/cron/")) {
    return NextResponse.next();
  }

  const hasRefreshCookie = Boolean(request.cookies.get(REFRESH_COOKIE)?.value);

  // Protección de APIs de negocio: Bearer JWT válido o cookie httpOnly de sesión
  if (pathname.startsWith("/api/")) {
    const token = bearerToken(request.headers.get("authorization"));
    if (token) {
      const valid = await verifyAccessToken(token).then(() => true).catch(() => false);
      if (valid) return NextResponse.next();
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
    if (!hasRefreshCookie) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
    return NextResponse.next();
  }

  if (PUBLIC_PAGES.has(pathname)) {
    return NextResponse.next();
  }

  if (!hasRefreshCookie) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
