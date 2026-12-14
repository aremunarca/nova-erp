import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { databaseNotConfigured } from "@/lib/api-error";
import { prisma } from "@/lib/prisma";
import { sendPushToSubscriptions } from "@/lib/web-push";

function isAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return process.env.NODE_ENV !== "production";

  const auth = request.headers.get("authorization") ?? "";
  if (auth === `Bearer ${secret}`) return true;

  const url = new URL(request.url);
  return url.searchParams.get("secret") === secret;
}

async function runCron(request: Request) {
  if (!process.env.DATABASE_URL) return databaseNotConfigured();
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const soonLimit = new Date(today.getTime() + 3 * 86_400_000);

  const companies = await prisma.company.findMany({
    where: { active: true },
    select: {
      id: true,
      name: true,
      pushSubscriptions: {
        select: { id: true, endpoint: true, p256dh: true, auth: true },
      },
    },
  });

  const results: Array<{
    companyId: string;
    companyName: string;
    receivableCount: number;
    payableCount: number;
    overdueCount: number;
    dueSoonCount: number;
    sent: number;
    expired: number;
  }> = [];

  for (const company of companies) {
    if (company.pushSubscriptions.length === 0) continue;

    const accounts = await prisma.pendingAccount.findMany({
      where: {
        companyId: company.id,
        status: { in: ["PENDING", "PARTIAL"] },
      },
      select: {
        id: true,
        type: true,
        balanceUsd: true,
        dueDate: true,
      },
    });

    if (accounts.length === 0) continue;

    let overdueCount = 0;
    let dueSoonCount = 0;
    let receivableCount = 0;
    let payableCount = 0;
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
      if (acc.dueDate) {
        if (acc.dueDate < today) overdueCount += 1;
        else if (acc.dueDate <= soonLimit) dueSoonCount += 1;
      }
    }

    const parts: string[] = [];
    if (receivableCount > 0) parts.push(`${receivableCount} cobro(s) ($${receivableUsd.toFixed(2)})`);
    if (payableCount > 0) parts.push(`${payableCount} pago(s) a proveedores ($${payableUsd.toFixed(2)})`);
    const urgency = overdueCount > 0 ? ` · ${overdueCount} vencida(s)` : "";

    const body = `${company.name}: ${parts.join(" y ")}${urgency}.`;

    const pushRes = await sendPushToSubscriptions(company.pushSubscriptions, {
      title: "Aviso de Cobros y Pagos Pendientes",
      body,
      url: "/notificaciones",
      tag: `nova-cron-${company.id}`,
    });

    results.push({
      companyId: company.id,
      companyName: company.name,
      receivableCount,
      payableCount,
      overdueCount,
      dueSoonCount,
      sent: pushRes.sent,
      expired: pushRes.expired,
    });
  }

  return Response.json({
    ok: true,
    ranAt: new Date().toISOString(),
    companiesNotified: results.length,
    results,
  });
}

export async function GET(request: Request) {
  return runCron(request);
}

export async function POST(request: Request) {
  return runCron(request);
}
