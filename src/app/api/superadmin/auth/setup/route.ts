import { z } from "zod";
import { HttpError, readBody, route } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/session";
import { createSuperAdminSession } from "@/lib/superadmin-auth";

const schema = z.object({
  fullName: z.string().trim().min(2, "Indica tu nombre").max(100),
  email: z.email("Correo inválido").toLowerCase().max(191),
  password: z.string().min(10, "La contraseña debe tener al menos 10 caracteres").max(200),
});

export const POST = route(async (request) => {
  const { fullName, email, password } = await readBody(request, schema);

  const count = await prisma.superAdmin.count();
  if (count > 0) {
    throw new HttpError(403, "Ya existe un SuperAdmin configurado.");
  }

  const passwordHash = await hashPassword(password);
  const admin = await prisma.superAdmin.create({
    data: { fullName, email, passwordHash },
  });

  return createSuperAdminSession(admin);
});
