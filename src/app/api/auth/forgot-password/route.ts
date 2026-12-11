import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { clientIp, readBody, route } from "@/lib/http";
import { sendPasswordReset } from "@/lib/mail";
import { enforce } from "@/lib/rate-limit";
import { createResetLink } from "@/lib/users";

const schema = z.object({ email: z.email().toLowerCase() });

export const POST = route(async (request) => {
  await enforce("forgot-ip", clientIp(request), 5);
  const { email } = await readBody(request, schema);
  await enforce("forgot-email", email, 3);

  const user = await prisma.user.findUnique({ where: { email } });
  if (user?.isActive) {
    const link = await createResetLink(user);
    // No se espera el envío: el tiempo de respuesta no debe revelar si el correo existe.
    sendPasswordReset(email, link).catch((error) => console.error("Fallo al enviar correo", error));
  }
  return NextResponse.json({ ok: true });
});


