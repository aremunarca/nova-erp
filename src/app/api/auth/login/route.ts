import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { clientIp, readBody, route, HttpError } from "@/lib/http";
import { clear, consume, isLocked, limitKey, lock, tooManyRequests } from "@/lib/rate-limit";
import { hashPassword, sessionResponse, verifyPassword } from "@/lib/session";

const MAX_FAILED = 5;
const MAX_FAILED_PER_EMAIL = 20;
const MAX_FAILED_PER_IP = 50;

const schema = z.object({ email: z.email().toLowerCase(), password: z.string().min(1).max(200) });

// Equilibra el tiempo de respuesta cuando el correo no existe.
const dummyHash = hashPassword("cuenta-inexistente");

export const POST = route(async (request: Request) => {
  const { email, password } = await readBody(request, schema);
  const ip = clientIp(request);

  // Se consume antes de verificar: los intentos paralelos no pueden colarse entre lectura y escritura.
  const hits = await Promise.all([
    consume(limitKey("login", `${ip}|${email}`), MAX_FAILED),
    consume(limitKey("login-email", email), MAX_FAILED_PER_EMAIL),
    consume(limitKey("login-ip", ip), MAX_FAILED_PER_IP),
  ]);
  if (hits.some(isLocked)) throw tooManyRequests();

  const user = await prisma.user.findUnique({ where: { email } });
  const valid = await verifyPassword(user?.passwordHash ?? (await dummyHash), password);

  if (!user || !valid || !user.isActive) {
    const failures = hits[0].count;
    await new Promise((resolve) => setTimeout(resolve, Math.min(100 * 2 ** failures, 3_000)));
    if (failures >= MAX_FAILED) {
      await lock(hits[0].key);
      throw tooManyRequests();
    }
    throw new HttpError(401, "Correo o contraseña incorrectos");
  }

  await Promise.all(hits.slice(0, 2).map((hit) => clear(hit.key)));
  return sessionResponse(user) as Promise<NextResponse>;
});
