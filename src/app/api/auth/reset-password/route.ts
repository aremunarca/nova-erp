import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { sha256 } from "@/lib/crypto";
import { clientIp, HttpError, readBody, route } from "@/lib/http";
import { enforce } from "@/lib/rate-limit";
import { hashPassword } from "@/lib/session";

const schema = z.object({
  token: z.string().min(20),
  password: z.string().min(10, "La contraseña debe tener al menos 10 caracteres").max(200),
});

export const POST = route(async (request) => {
  await enforce("reset", clientIp(request), 10);
  const { token, password } = await readBody(request, schema);
  const tokenHash = sha256(token);
  const passwordHash = await hashPassword(password);

  await prisma.$transaction(async (tx) => {
    // updateMany condicional: dos usos simultáneos del token no pueden ganar ambos.
    const { count } = await tx.passwordResetToken.updateMany({
      where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    });
    if (count !== 1) throw new HttpError(400, "El enlace no es válido o ya caducó");
    const { userId } = await tx.passwordResetToken.findUniqueOrThrow({ where: { tokenHash } });
    await tx.user.update({ where: { id: userId }, data: { passwordHash, tokenVersion: { increment: 1 } } });
    await tx.refreshToken.deleteMany({ where: { userId } });
  });
  return NextResponse.json({ ok: true });
});
