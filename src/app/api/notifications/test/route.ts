import { NextResponse } from "next/server";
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

    const subs = await prisma.pushSubscription.findMany({
      where: { userId: user.id, companyId },
      select: { id: true, endpoint: true, p256dh: true, auth: true },
    });

    if (subs.length === 0) {
      return NextResponse.json(
        { error: "No tienes notificaciones push activadas en este dispositivo." },
        { status: 400 },
      );
    }

    const [receivableCount, payableCount] = await Promise.all([
      prisma.pendingAccount.count({
        where: { companyId, type: "RECEIVABLE", status: { in: ["PENDING", "PARTIAL"] } },
      }),
      prisma.pendingAccount.count({
        where: { companyId, type: "PAYABLE", status: { in: ["PENDING", "PARTIAL"] } },
      }),
    ]);

    const body =
      receivableCount + payableCount > 0
        ? `Tienes ${receivableCount} cobro(s) a clientes y ${payableCount} pago(s) a proveedores pendientes.`
        : "Las notificaciones push están activas correctamente.";

    const result = await sendPushToSubscriptions(subs, {
      title: "Nova Work · Prueba de notificaciones",
      body,
      url: "/notificaciones",
      tag: "nova-test-push",
    });

    return Response.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof HttpError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "No se pudo enviar la notificación" }, { status: 500 });
  }
}
