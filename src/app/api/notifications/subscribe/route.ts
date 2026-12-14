import { NextResponse } from "next/server";
import { z } from "zod";
import { databaseNotConfigured } from "@/lib/api-error";
import { HttpError, requireAuthUser } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { resolveCompanyId } from "@/lib/prisma-tenant";
import { getVapidPublicKey } from "@/lib/web-push";

const subscribeSchema = z.object({
  endpoint: z.string().url().max(500),
  keys: z.object({
    p256dh: z.string().min(1).max(255),
    auth: z.string().min(1).max(255),
  }),
});

const unsubscribeSchema = z.object({
  endpoint: z.string().url().max(500).optional(),
});

export async function GET(request: Request) {
  if (!process.env.DATABASE_URL) return databaseNotConfigured();
  try {
    const user = await requireAuthUser(request);
    const companyId = await resolveCompanyId(request);
    const count = await prisma.pushSubscription.count({
      where: { userId: user.id, companyId },
    });
    return Response.json({
      subscribed: count > 0,
      count,
      vapidPublicKey: getVapidPublicKey(),
    });
  } catch (err) {
    if (err instanceof HttpError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
}

export async function POST(request: Request) {
  if (!process.env.DATABASE_URL) return databaseNotConfigured();
  try {
    const user = await requireAuthUser(request);
    const companyId = await resolveCompanyId(request);
    const body = await request.json().catch(() => null);
    const parsed = subscribeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Suscripción push inválida" }, { status: 400 });
    }

    const { endpoint, keys } = parsed.data;
    const userAgent = request.headers.get("user-agent")?.slice(0, 255) ?? null;

    await prisma.pushSubscription.upsert({
      where: { endpoint },
      update: {
        userId: user.id,
        companyId,
        p256dh: keys.p256dh,
        auth: keys.auth,
        userAgent,
      },
      create: {
        userId: user.id,
        companyId,
        endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
        userAgent,
      },
    });

    return Response.json({ ok: true });
  } catch (err) {
    if (err instanceof HttpError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Error guardando suscripción" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  if (!process.env.DATABASE_URL) return databaseNotConfigured();
  try {
    const user = await requireAuthUser(request);
    const body = await request.json().catch(() => ({}));
    const parsed = unsubscribeSchema.safeParse(body);

    if (parsed.success && parsed.data.endpoint) {
      await prisma.pushSubscription.deleteMany({
        where: { userId: user.id, endpoint: parsed.data.endpoint },
      });
    } else {
      await prisma.pushSubscription.deleteMany({
        where: { userId: user.id },
      });
    }

    return Response.json({ ok: true });
  } catch (err) {
    if (err instanceof HttpError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Error eliminando suscripción" }, { status: 500 });
  }
}
