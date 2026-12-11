import type { Role, User } from "@/generated/prisma/client";
import { unstable_rethrow } from "next/navigation";
import { connection, NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { prisma } from "@/lib/prisma";
import { sha256 } from "@/lib/crypto";
import { bearerToken, verifyAccessToken } from "@/lib/jwt";
import { readRefreshCookie } from "@/lib/session";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly headers?: Record<string, string>,
  ) {
    super(message);
  }
}

type Handler<C> = (request: Request, context: C) => Promise<Response>;

export function route<C = unknown>(handler: Handler<C>): Handler<C> {
  return async (request, context) => {
    try {
      await connection(); // ninguna ruta de la API debe prerenderizarse en el build
      return await handler(request, context);
    } catch (error) {
      unstable_rethrow(error);
      if (error instanceof HttpError) {
        return NextResponse.json({ error: error.message }, { status: error.status, headers: error.headers });
      }
      if (error instanceof ZodError) {
        return NextResponse.json({ error: error.issues[0]?.message ?? "Datos inválidos" }, { status: 400 });
      }
      console.error(error);
      // APP_DEBUG=true expone el detalle al cliente; nunca debe activarse en producción.
      if (process.env.APP_DEBUG === "true") {
        const detail = error instanceof Error ? error : new Error(String(error));
        return NextResponse.json({ error: detail.message || "Error interno", stack: detail.stack }, { status: 500 });
      }
      return NextResponse.json({ error: "Error interno" }, { status: 500 });
    }
  };
}

export async function readBody<T>(request: Request, schema: ZodType<T>): Promise<T> {
  const body = await request.json().catch(() => {
    throw new HttpError(400, "JSON inválido");
  });
  return schema.parse(body);
}

/**
 * proxy.ts valida la firma; aquí se comprueba el estado actual del usuario, de
 * modo que un JWT vigente deja de servir si se desactiva la cuenta o cambia la contraseña.
 */
export async function requireUser(request: Request, ...roles: Role[]): Promise<User> {
  const token = bearerToken(request.headers.get("authorization"));
  if (!token) throw new HttpError(401, "No autorizado");
  const claims = await verifyAccessToken(token).catch(() => {
    throw new HttpError(401, "No autorizado");
  });
  const user = await prisma.user.findUnique({ where: { id: claims.sub } });
  if (!user || !user.isActive || user.tokenVersion !== claims.tv) throw new HttpError(401, "No autorizado");
  if (roles.length > 0 && !roles.includes(user.role)) throw new HttpError(403, "Permisos insuficientes");
  return user;
}

/**
 * Verifica la sesión por JWT (Authorization: Bearer) o por la cookie httpOnly `rm_refresh`.
 * Garantiza que todas las rutas protegidas de /api/* validen usuario activo en base de datos.
 */
export async function requireAuthUser(request: Request, ...roles: Role[]): Promise<User> {
  const token = bearerToken(request.headers.get("authorization"));
  if (token) {
    return requireUser(request, ...roles);
  }

  const refresh = readRefreshCookie(request);
  if (!refresh) throw new HttpError(401, "No autorizado");

  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: sha256(refresh) },
    include: { user: true },
  });
  if (!stored || stored.revoked || stored.expiresAt <= new Date() || !stored.user.isActive) {
    throw new HttpError(401, "No autorizado");
  }
  if (roles.length > 0 && !roles.includes(stored.user.role)) {
    throw new HttpError(403, "Permisos insuficientes");
  }
  return stored.user;
}

/** Atajo para rutas API que devuelven Response directamente: devuelve 401/403 si no hay sesión válida, o null. */
export async function guardSession(request: Request, ...roles: Role[]): Promise<Response | null> {
  try {
    await requireAuthUser(request, ...roles);
    return null;
  } catch (err) {
    if (err instanceof HttpError) {
      return NextResponse.json({ error: err.message }, { status: err.status, headers: err.headers });
    }
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
}

export function clientIp(request: Request): string {
  if (process.env.TRUST_PROXY === "true") {
    const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    if (forwarded) return forwarded;
  }
  return request.headers.get("x-real-ip") ?? "local";
}
