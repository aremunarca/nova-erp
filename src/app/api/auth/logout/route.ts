import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sha256 } from "@/lib/crypto";
import { route } from "@/lib/http";
import { clearSessionCookie, readRefreshCookie } from "@/lib/session";

export const POST = route(async (request) => {
  const token = readRefreshCookie(request);
  if (token) await prisma.refreshToken.deleteMany({ where: { tokenHash: sha256(token) } });
  const response = NextResponse.json({ ok: true });
  clearSessionCookie(response);
  return response;
});
