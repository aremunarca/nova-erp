import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { databaseNotConfigured } from "@/lib/api-error";
import { HttpError, requireAuthUser } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { resolveCompanyId } from "@/lib/prisma-tenant";
import { sendPushToSubscriptions } from "@/lib/web-push";

export async function POST(request: Request) {
  if (!process.env.DATABASE_URL) return databaseNotConfigured();
  try {
    const user = await requireAuthUser(request);
    const companyId = await resolveCompanyId(request);

    const body = await request.json().catch(() => ({}));
    const endpoint = typeof body?.endpoint === "string" ? body.endpoint : null;

    const subs = await prisma.pushSubscription.findMany({
      where: {
        userId: user.id,
        companyId,
        ...(endpoint ? { endpoint } : {}),
      },
      select: { id: true, endpoint: true, p256dh: true, auth: true },
    });

    if (subs.length === 0) {
      return Response.json({ ok: true, sent: 0 });
    }

    const accounts = await prisma.pendingAccount.findMany({
      where: {
        companyId,
        status: { in: ["PENDING", "PARTIAL"] },
      },
      select: {
        type: true,
        balanceUsd: true,
        dueDate: true,
      },
    });

    if (accounts.length === 0) {
      return Response.json({ ok: true, sent: 0 });
    }

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    let receivableCount = 0;
    let payableCount = 0;
    let overdueCount = 0;
    let receivableUsd = new Prisma.Decimal(0);
    let payableUsd = new Prisma.Decimal(0);

    for (const acc of accounts) {
      if (acc.type === "RECEIVABLE") {
        receivableCount += 1;
        receivableUsd = receivableUsd.plus(acc.balanceUsd);
      } else {
        payableCount += 1;
        payableUsd = payableUsd.plus(acc.balanceUsd);
      }
      if (acc.dueDate && acc.dueDate < today) {
        overdueCount += 1;
      }
    }

    const parts: string[] = [];
    if (receivableCount > 0) {
      parts.push(`${receivableCount} cobro(s) a clientes ($${receivableUsd.toFixed(2)})`);
    }
    if (payableCount > 0) {
      parts.push(`${payableCount} pago(s) a proveedores ($${payableUsd.toFixed(2)})`);
    }
    const urgency = overdueCount > 0 ? ` · ${overdueCount} vencida(s)` : "";

    const result = await sendPushToSubscriptions(subs, {
      title: "Nova Work · Avisos pendientes",
      body: `Tienes ${parts.join(" y ")}${urgency}.`,
      url: "/notificaciones",
      tag: `nova-login-${companyId}`,
    });

    return Response.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof HttpError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Error enviando resumen" }, { status: 500 });
  }
}
