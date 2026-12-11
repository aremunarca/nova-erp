import { hash, verify } from "@node-rs/argon2";
import type { User } from "@/generated/prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { randomToken, sha256 } from "@/lib/crypto";
import { signAccessToken } from "@/lib/jwt";
import { parseSidebarItems, type SidebarModuleId } from "@/lib/sidebar-modules";

const REFRESH_COOKIE = "rm_refresh";
const REFRESH_DAYS = 14;
const COOKIE_PATH = "/";

export function hashPassword(password: string): Promise<string> {
  return hash(password);
}

export function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  return verify(passwordHash, password).catch(() => false);
}

export function publicUser(user: User) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    isActive: user.isActive
  };
}

export function readRefreshCookie(request: Request): string | null {
  const cookies = request.headers.get("cookie") ?? "";
  const match = cookies.match(new RegExp(`(?:^|;\\s*)${REFRESH_COOKIE}=([^;]+)`));
  return match ? match[1] : null;
}

function setRefreshCookie(response: NextResponse, value: string, maxAge: number) {
  response.cookies.set(REFRESH_COOKIE, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: COOKIE_PATH,
    maxAge,
  });
}

export function clearSessionCookie(response: NextResponse) {
  setRefreshCookie(response, "", 0);
}

/** Emite el JWT de acceso y un refresh token de un solo uso. */
export async function sessionResponse(user: User): Promise<NextResponse> {
  const refresh = randomToken();
  await prisma.refreshToken.create({
    data: {
      tokenHash: sha256(refresh),
      userId: user.id,
      expiresAt: new Date(Date.now() + REFRESH_DAYS * 86_400_000),
    },
  });

  const membership = await prisma.companyUser.findFirst({
    where: {
      userId: user.id,
      active: true,
      ...(user.activeCompanyId ? { companyId: user.activeCompanyId } : {}),
    },
    include: {
      company: {
        select: { id: true, name: true, logoUrl: true, taxId: true, phone: true, email: true, address: true },
      },
      companyRole: { select: { id: true, name: true, sidebarItems: true } },
    },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  });

  const allowedModules: SidebarModuleId[] | null = membership?.companyRole
    ? parseSidebarItems(membership.companyRole.sidebarItems)
    : null;

  const accessToken = await signAccessToken({ sub: user.id, role: user.role, tv: user.tokenVersion });
  const response = NextResponse.json({
    accessToken,
    user: {
      ...publicUser(user),
      activeCompany: membership?.company ?? null,
      companyRoleName: membership?.companyRole?.name ?? null,
      allowedModules,
    },
  });
  setRefreshCookie(response, refresh, REFRESH_DAYS * 86_400);
  return response;
}
