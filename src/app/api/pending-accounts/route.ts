import { Prisma } from "@/generated/prisma/client";
import { databaseNotConfigured } from "@/lib/api-error";
import { guardSession } from "@/lib/http";
import { fetchBcvRate } from "@/lib/bcv-rate";
import { pendingAccountCreateSchema } from "@/lib/pending-accounts-schema";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";

export async function GET(request: Request) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }
  const denied = await guardSession(request);
  if (denied) return denied;

  const sp = new URL(request.url).searchParams;
  const type = sp.get("type") === "PAYABLE" ? "PAYABLE" : "RECEIVABLE";
  const hideZero = sp.get("hideZero") !== "false";
  const statusParam = sp.get("status");
  const q = (sp.get("q") ?? "").trim();

  const where: Prisma.PendingAccountWhereInput = { type };
  if (statusParam === "PAID") {
    where.status = "PAID";
  } else if (statusParam === "PENDING") {
    where.status = { in: ["PENDING", "PARTIAL"] };
  } else if (statusParam !== "ALL" && hideZero) {
    where.status = { in: ["PENDING", "PARTIAL"] };
  }

  if (q) {
    const num = /^\d+$/.test(q) ? Number(q) : null;
    where.OR = [
      { subjectName: { contains: q } },
      { documentNumber: { contains: q } },
      { note: { contains: q } },
      { observations: { contains: q } },
      { customer: { name: { contains: q } } },
      { customer: { documentId: { contains: q } } },
      ...(num !== null ? [{ number: num }, { sale: { number: num } }] : []),
    ];
  }

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  let bcvRate: string | null = null;
  try {
    bcvRate = (await fetchBcvRate()).rate;
  } catch {
    bcvRate = null;
  }

  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const accounts = await prisma.pendingAccount.findMany({
      where,
      include: {
        customer: { select: { id: true, name: true, documentId: true, phone: true } },
        seller: { select: { id: true, code: true, name: true, phone: true } },
        sale: { select: { id: true, number: true, paymentCondition: true, createdAt: true } },
        payments: { orderBy: { createdAt: "desc" } },
        followUps: { orderBy: { createdAt: "desc" } },
      },
      orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
    });

    let totalBalanceUsd = new Prisma.Decimal(0);

    const formatted = accounts.map((a) => {
      if (a.status !== "PAID") {
        totalBalanceUsd = totalBalanceUsd.plus(a.balanceUsd);
      }
      const subjectLabel = a.customer
        ? `Cliente: ${a.customer.name}`
        : a.subjectName || (a.type === "PAYABLE" ? "Proveedor" : "Cliente");
      const subjectKey = a.customer ? `customer:${a.customer.id}` : `subject:${subjectLabel.toLowerCase()}`;

      let daysRemaining: number | null = null;
      if (a.dueDate) {
        daysRemaining = Math.ceil((a.dueDate.getTime() - today.getTime()) / 86_400_000);
      }

      return {
        id: a.id,
        number: a.number,
        type: a.type,
        subjectKey,
        subjectLabel,
        status: a.status,
        overdue: a.status !== "PAID" && daysRemaining !== null && daysRemaining < 0,
        daysRemaining,
        totalUsd: a.totalUsd.toFixed(2),
        totalBs: a.totalBs.toFixed(2),
        paidUsd: a.paidUsd.toFixed(2),
        paidBs: a.paidBs.toFixed(2),
        balanceUsd: a.balanceUsd.toFixed(2),
        balanceBs: a.balanceBs.toFixed(2),
        documentNumber: a.documentNumber,
        issueDate: a.issueDate ? a.issueDate.toISOString().slice(0, 10) : null,
        dueDate: a.dueDate ? a.dueDate.toISOString().slice(0, 10) : null,
        note: a.note,
        observations: a.observations,
        createdAt: a.createdAt.toISOString(),
        customer: a.customer,
        seller: a.seller,
        sale: a.sale
          ? {
              id: a.sale.id,
              number: a.sale.number,
              paymentCondition: a.sale.paymentCondition,
              createdAt: a.sale.createdAt.toISOString(),
            }
          : null,
        payments: a.payments.map((p) => ({
          id: p.id,
          paymentMethodName: p.paymentMethodName,
          method: p.method,
          currency: p.currency,
          amount: p.amount.toFixed(2),
          exchangeRate: p.exchangeRate.toString(),
          amountUsd: p.amountUsd.toFixed(2),
          amountBs: p.amountBs.toFixed(2),
          note: p.note,
          createdAt: p.createdAt.toISOString(),
        })),
        followUps: a.followUps.map((f) => ({
          id: f.id,
          authorName: f.authorName,
          comment: f.comment,
          channel: f.channel,
          createdAt: f.createdAt.toISOString(),
        })),
      };
    });

    return Response.json(
      {
        accounts: formatted,
        totalBalanceUsd: totalBalanceUsd.toFixed(2),
        bcvRate,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("GET /api/pending-accounts failed", error);
    return Response.json({ error: "No se pudieron cargar las cuentas pendientes." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }
  const denied = await guardSession(request);
  if (denied) return denied;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "El cuerpo de la solicitud debe ser JSON válido." }, { status: 400 });
  }

  const parsed = pendingAccountCreateSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Los datos de la cuenta no son válidos." },
      { status: 400 },
    );
  }

  let bcvRate;
  try {
    bcvRate = await fetchBcvRate();
  } catch {
    return Response.json({ error: "No se pudo confirmar la tasa del BCV." }, { status: 503 });
  }

  try {
    const { prisma, companyId } = await getRequestTenantPrisma(request);
    const { type, customerId, subjectName, totalUsd, documentNumber, issueDate, dueDate, note, observations } =
      parsed.data;
    if (customerId) {
      const customer = await prisma.customer.findFirst({ where: { id: customerId, active: true }, select: { id: true } });
      if (!customer) {
        return Response.json({ error: "El cliente seleccionado no está disponible." }, { status: 404 });
      }
    }

    const totalUsdDec = new Prisma.Decimal(totalUsd.toFixed(2));
    const totalBsDec = totalUsdDec.mul(new Prisma.Decimal(bcvRate.rate)).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const now = new Date();
    const resolvedIssueDate = issueDate
      ? new Date(`${issueDate}T00:00:00.000Z`)
      : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

    const created = await prisma.$transaction(async (tx) => {
      const nextNumber =
        ((await tx.pendingAccount.aggregate({ where: { companyId }, _max: { number: true } }))._max.number ?? 0) + 1;

      return tx.pendingAccount.create({
        data: {
          companyId,
          number: nextNumber,
          type,
          customerId: type === "RECEIVABLE" ? customerId || null : null,
          subjectName: subjectName || null,
          status: "PENDING",
          totalUsd: totalUsdDec,
          totalBs: totalBsDec,
          paidUsd: new Prisma.Decimal(0),
          paidBs: new Prisma.Decimal(0),
          balanceUsd: totalUsdDec,
          balanceBs: totalBsDec,
          documentNumber: documentNumber || null,
          issueDate: resolvedIssueDate,
          dueDate: dueDate ? new Date(`${dueDate}T00:00:00.000Z`) : null,
          note: note || (type === "PAYABLE" ? "Cuenta por pagar" : "Cuenta por cobrar"),
          observations: observations || null,
        },
        select: { id: true, number: true },
      });
    });

    return Response.json({ account: created }, { status: 201 });
  } catch (error) {
    console.error("POST /api/pending-accounts failed", error);
    return Response.json({ error: "No se pudo crear la cuenta pendiente." }, { status: 500 });
  }
}
