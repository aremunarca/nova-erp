import { NextResponse } from "next/server";
import { sha256 } from "@/lib/crypto";
import { route } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { clearSuperAdminCookie, readSuperAdminCookie } from "@/lib/superadmin-auth";

export const POST = route(async (request) => {
  const token = readSuperAdminCookie(request);
  if (token) {
    await prisma.superAdminSession.updateMany({
      where: { tokenHash: sha256(token) },
      data: { revoked: true },
    });
  }
  const response = NextResponse.json({ ok: true });
  clearSuperAdminCookie(response);
  return response;
});
