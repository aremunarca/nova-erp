import { z } from "zod";
import { clientIp, HttpError, readBody, route } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { clear, consume, isLocked, limitKey, lock, tooManyRequests } from "@/lib/rate-limit";
import { hashPassword, verifyPassword } from "@/lib/session";
import { createSuperAdminSession } from "@/lib/superadmin-auth";

const MAX_FAILED = 5;
const schema = z.object({
  email: z.email().toLowerCase(),
  password: z.string().min(1).max(200),
});
const dummyHash = hashPassword("superadmin-dummy");

export const POST = route(async (request) => {
  const { email, password } = await readBody(request, schema);
  const ip = clientIp(request);

  const hit = await consume(limitKey("sa-login", `${ip}|${email}`), MAX_FAILED);
  if (isLocked(hit)) throw tooManyRequests();

  const admin = await prisma.superAdmin.findUnique({ where: { email } });
  const valid = await verifyPassword(admin?.passwordHash ?? (await dummyHash), password);

  if (!admin || !valid || !admin.isActive) {
    if (hit.count >= MAX_FAILED) {
      await lock(hit.key);
      throw tooManyRequests();
    }
    throw new HttpError(401, "Correo o contraseña incorrectos");
  }

  await clear(hit.key);
  return createSuperAdminSession(admin);
});
