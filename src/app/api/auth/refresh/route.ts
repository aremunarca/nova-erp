import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sha256 } from "@/lib/crypto";
import { route } from "@/lib/http";
import { clearSessionCookie, readRefreshCookie, sessionResponse } from "@/lib/session";

function unauthorized() {
  const response = NextResponse.json({ error: "No autorizado" }, { status: 401 });
  clearSessionCookie(response);
  return response;
}

export const POST = route(async (request) => {
  const token = readRefreshCookie(request);
  if (!token) return unauthorized();
  const tokenHash = sha256(token);

  const { count } = await prisma.refreshToken.updateMany({
    where: { tokenHash, revoked: false, expiresAt: { gt: new Date() } },
    data: { revoked: true },
  });
  const stored = await prisma.refreshToken.findUnique({ where: { tokenHash }, include: { user: true } });
  if (!stored) return unauthorized();
  if (count !== 1) {
    // Reutilizar un token ya rotado indica robo: se cierran todas las sesiones del usuario.
    if (stored.revoked) await prisma.refreshToken.deleteMany({ where: { userId: stored.userId } });
    return unauthorized();
  }
  if (!stored.user.isActive) return unauthorized();
  return sessionResponse(stored.user);
});
