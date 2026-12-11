import { Prisma } from "@/generated/prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { clientIp, HttpError, readBody, route } from "@/lib/http";
import { enforce } from "@/lib/rate-limit";
import { hashPassword, sessionResponse } from "@/lib/session";
import { getSettings } from "@/lib/settings";

const schema = z.object({
  email: z.email("Correo inválido").toLowerCase().max(191),
  password: z.string().min(10, "La contraseña debe tener al menos 10 caracteres").max(200),
  fullName: z.string().trim().min(2, "Indica tu nombre").max(100),
});

const BOOTSTRAP_LOCK = "report_marketing_bootstrap";

export const POST = route(async (request) => {
  await enforce("register", clientIp(request), 10);
  const { password, ...data } = await readBody(request, schema);
  const passwordHash = await hashPassword(password);
  const { general } = await getSettings();

  // El bloqueo evita que dos registros simultáneos se conviertan ambos en el primer ADMIN.
  const user = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT GET_LOCK(${BOOTSTRAP_LOCK}, 10)`;
    try {
      const first = (await tx.user.count()) === 0;
      if (!first && !general.registrationOpen) throw new HttpError(403, "El registro está cerrado. Pide acceso a un administrador.");
      return await tx.user.create({
        data: { ...data, passwordHash, role: first ? "ADMIN" : "VIEWER" },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new HttpError(409, "Ese correo ya está registrado");
      }
      throw error;
    } finally {
      await tx.$queryRaw`SELECT RELEASE_LOCK(${BOOTSTRAP_LOCK})`;
    }
  });
  return sessionResponse(user);
});
