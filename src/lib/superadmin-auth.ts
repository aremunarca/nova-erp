import { NextResponse } from "next/server";
import type { SuperAdmin } from "@/generated/prisma/client";
import { randomToken, sha256 } from "@/lib/crypto";
import { HttpError } from "@/lib/http";
import { prisma } from "@/lib/prisma";

export const SA_COOKIE = "sa_session";
const SA_TTL_DAYS = 7;

export function readSuperAdminCookie(request: Request): string | null {
  const cookies = request.headers.get("cookie") ?? "";
  const match = cookies.match(new RegExp(`(?:^|;\\s*)${SA_COOKIE}=([^;]+)`));
  return match ? match[1] : null;
}

export function clearSuperAdminCookie(response: NextResponse) {
  response.cookies.set(SA_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function createSuperAdminSession(admin: SuperAdmin): Promise<NextResponse> {
  const token = randomToken();
  await prisma.superAdminSession.create({
    data: {
      superAdminId: admin.id,
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + SA_TTL_DAYS * 86_400_000),
    },
  });

  const response = NextResponse.json({
    superAdmin: {
      id: admin.id,
      email: admin.email,
      fullName: admin.fullName,
    },
  });

  response.cookies.set(SA_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SA_TTL_DAYS * 86_400,
  });

  return response;
}

export async function getSuperAdminFromRequest(request: Request): Promise<SuperAdmin | null> {
  const token = readSuperAdminCookie(request);
  if (!token) return null;

  const session = await prisma.superAdminSession.findUnique({
    where: { tokenHash: sha256(token) },
    include: { superAdmin: true },
  });

  if (!session || session.revoked || session.expiresAt <= new Date() || !session.superAdmin.isActive) {
    return null;
  }

  return session.superAdmin;
}

export async function requireSuperAdmin(request: Request): Promise<SuperAdmin> {
  const admin = await getSuperAdminFromRequest(request);
  if (!admin) {
    throw new HttpError(401, "Sesión de SuperAdmin no autorizada.");
  }
  return admin;
}

export async function guardSuperAdmin(request: Request): Promise<Response | null> {
  try {
    await requireSuperAdmin(request);
    return null;
  } catch (err) {
    if (err instanceof HttpError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
}
