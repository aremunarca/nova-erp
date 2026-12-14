import { Prisma } from "@/generated/prisma/client";
import { databaseNotConfigured } from "@/lib/api-error";
import { guardSession } from "@/lib/http";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";

export async function GET(request: Request) {
  if (!process.env.DATABASE_URL) return databaseNotConfigured();
  const denied = await guardSession(request);
  if (denied) return denied;

  const sp = new URL(request.url).searchParams;
  const filter = sp.get("filter") ?? "all"; // all | overdue | soon
  const typeFilter = sp.get("type") ?? "ALL"; // ALL | RECEIVABLE | PAYABLE
  const q = (sp.get("q") ?? "").trim().toLowerCase();

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  const { prisma, companyId } = await getRequestTenantPrisma(request);
  const [company, accounts] = await Promise.all([
    prisma.company.findUnique({ where: { id: companyId }, select: { name: true } }),
    prisma.pendingAccount.findMany({
    where: {
      status: { in: ["PENDING", "PARTIAL"] },
    },
    include: {
      customer: { select: { id: true, name: true, documentId: true, phone: true } },
      seller: { select: { id: true, code: true, name: true, phone: true } },
      sale: { select: { id: true, number: true, createdAt: true } },
      followUps: { orderBy: { createdAt: "desc" }, take: 3 },
    },
      orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
    }),
  ]);

  let overdueCount = 0;
  let dueSoonCount = 0;
  let receivableCount = 0;
  let payableCount = 0;
  let totalReceivableUsd = new Prisma.Decimal(0);
  let totalPayableUsd = new Prisma.Decimal(0);

  const items = accounts
    .map((a) => {
      if (a.type === "RECEIVABLE") {
        receivableCount += 1;
        totalReceivableUsd = totalReceivableUsd.plus(a.balanceUsd);
      } else {
        payableCount += 1;
        totalPayableUsd = totalPayableUsd.plus(a.balanceUsd);
      }

      const customerName =
        a.customer?.name ||
        a.subjectName ||
        (a.type === "PAYABLE" ? "Proveedor" : "Cliente");
      const phone = a.customer?.phone || a.seller?.phone || null;

      const daysRemaining = a.dueDate
        ? Math.ceil((a.dueDate.getTime() - today.getTime()) / 86_400_000)
        : null;

      const urgency: "OVERDUE" | "SOON" | "NORMAL" =
        daysRemaining !== null && daysRemaining < 0
          ? "OVERDUE"
          : daysRemaining !== null && daysRemaining <= 3
            ? "SOON"
            : "NORMAL";

      if (urgency === "OVERDUE") overdueCount += 1;
      else if (urgency === "SOON") dueSoonCount += 1;

      const lastWhatsapp = a.followUps.find((f) => f.channel === "WHATSAPP") ?? null;

      return {
        id: a.id,
        type: a.type,
        number: a.number,
        saleNumber: a.sale?.number ?? null,
        customerId: a.customer?.id ?? null,
        customerName,
        customerDocumentId: a.customer?.documentId ?? null,
        customerPhone: phone,
        status: a.status,
        totalUsd: a.totalUsd.toFixed(2),
        paidUsd: a.paidUsd.toFixed(2),
        balanceUsd: a.balanceUsd.toFixed(2),
        balanceBs: a.balanceBs.toFixed(2),
        dueDate: a.dueDate ? a.dueDate.toISOString().slice(0, 10) : null,
        daysRemaining,
        urgency,
        note: a.note,
        lastWhatsappAt: lastWhatsapp ? lastWhatsapp.createdAt.toISOString() : null,
        followUpsCount: a.followUps.length,
      };
    })
    .filter((item) => {
      if (typeFilter === "RECEIVABLE" && item.type !== "RECEIVABLE") return false;
      if (typeFilter === "PAYABLE" && item.type !== "PAYABLE") return false;
      if (filter === "overdue" && item.urgency !== "OVERDUE") return false;
      if (filter === "soon" && item.urgency !== "SOON" && item.urgency !== "OVERDUE") return false;
      if (q) {
        const hay = `${item.customerName} ${item.customerDocumentId ?? ""} ${item.customerPhone ?? ""} #${item.number} ${item.note ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

  const rank = { OVERDUE: 0, SOON: 1, NORMAL: 2 };
  items.sort((a, b) => {
    if (rank[a.urgency] !== rank[b.urgency]) return rank[a.urgency] - rank[b.urgency];
    if (a.daysRemaining !== null && b.daysRemaining !== null) return a.daysRemaining - b.daysRemaining;
    if (a.daysRemaining !== null) return -1;
    if (b.daysRemaining !== null) return 1;
    return b.number - a.number;
  });

  return Response.json({
    companyName: company?.name ?? "",
    summary: {
      totalCount: accounts.length,
      receivableCount,
      payableCount,
      overdueCount,
      dueSoonCount,
      totalReceivableUsd: totalReceivableUsd.toFixed(2),
      totalPayableUsd: totalPayableUsd.toFixed(2),
    },
    items,
  });
}
