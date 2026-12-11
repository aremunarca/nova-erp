import { NextResponse } from "next/server";
import { z } from "zod";
import { HttpError, readBody, route, requireAuthUser } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { hashPassword, publicUser, sessionResponse, verifyPassword } from "@/lib/session";

const profileSchema = z.object({
  fullName: z.string().trim().min(2, "El nombre debe tener al menos 2 caracteres.").max(100).optional(),
  email: z.string().trim().email("Ingresa un correo electrónico válido.").max(191).toLowerCase().optional(),
  currentPassword: z.string().min(1).max(200).optional(),
  newPassword: z.string().min(8, "La nueva contraseña debe tener al menos 8 caracteres.").max(200).optional(),
});

export const PATCH = route(async (request: Request) => {
  const user = await requireAuthUser(request);
  const data = await readBody(request, profileSchema);

  if (!data.fullName && !data.email && !data.newPassword) {
    throw new HttpError(400, "No se enviaron cambios para guardar.");
  }

  if (data.email && data.email !== user.email) {
    const existing = await prisma.user.findUnique({
      where: { email: data.email },
      select: { id: true },
    });
    if (existing && existing.id !== user.id) {
      throw new HttpError(409, "Ya existe una cuenta registrada con ese correo.");
    }
  }

  let nextPasswordHash: string | undefined;
  if (data.newPassword) {
    if (!data.currentPassword) {
      throw new HttpError(400, "Debes ingresar tu contraseña actual.");
    }
    const validCurrent = await verifyPassword(user.passwordHash, data.currentPassword);
    if (!validCurrent) {
      throw new HttpError(400, "La contraseña actual es incorrecta.");
    }
    nextPasswordHash = await hashPassword(data.newPassword);
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      ...(data.fullName ? { fullName: data.fullName } : {}),
      ...(data.email ? { email: data.email } : {}),
      ...(nextPasswordHash
        ? { passwordHash: nextPasswordHash, tokenVersion: { increment: 1 } }
        : {}),
    },
  });

  if (nextPasswordHash) {
    return sessionResponse(updated);
  }

  return NextResponse.json({ user: publicUser(updated) });
});
