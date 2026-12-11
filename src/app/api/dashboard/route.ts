import { Prisma } from "@/generated/prisma/client";
import { databaseNotConfigured } from "@/lib/api-error";
import { fetchBcvRate } from "@/lib/bcv-rate";
import { requireAuthUser } from "@/lib/http";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";

const MONTH_LABELS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const LOW_STOCK_THRESHOLD = 5;
const EXPIRING_DAYS_AHEAD = 5;

function pctDelta(current: number, previous: number): number | null {
  if (previous === 0) return current > 0 ? 100 : 0;
  return Number((((current - previous) / Math.abs(previous)) * 100).toFixed(2));
}

export async function GET(request: Request) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }
  let user;
  try {
    user = await requireAuthUser(request);
  } catch {
    return Response.json({ error: "No autorizado" }, { status: 401 });
  }

  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();

  const currentMonthStart = new Date(Date.UTC(year, month, 1));
  const nextMonthStart = new Date(Date.UTC(year, month + 1, 1));
  const prevMonthStart = new Date(Date.UTC(year, month - 1, 1));
  const sixMonthsStart = new Date(Date.UTC(year, month - 5, 1));

  const todayStart = new Date(Date.UTC(year, month, now.getUTCDate()));
  const tomorrowStart = new Date(todayStart.getTime() + 86_400_000);
  const expiringLimit = new Date(todayStart.getTime() + (EXPIRING_DAYS_AHEAD + 1) * 86_400_000);

  let bcvRate: string | null = null;
  try {
    bcvRate = (await fetchBcvRate()).rate;
  } catch {
    bcvRate = null;
  }
  const fallbackRate = bcvRate && Number(bcvRate) > 0 ? new Prisma.Decimal(bcvRate) : null;

  try {
    const { prisma } = await getRequestTenantPrisma(request);

    const [
      sales6m,
      saleCosts6m,
      commissions6m,
      expenses6m,
      candidateLowStockProducts,
      expiringAccounts,
    ] = await Promise.all([
      prisma.sale.findMany({
        where: { createdAt: { gte: sixMonthsStart, lt: nextMonthStart } },
        select: { id: true, totalUsd: true, createdAt: true },
      }),
      prisma.inventoryMovement.findMany({
        where: {
          saleId: { not: null },
          type: "OUT",
          createdAt: { gte: sixMonthsStart, lt: nextMonthStart },
        },
        select: { quantity: true, unitCostUsd: true, createdAt: true },
      }),
      prisma.bankMovement.findMany({
        where: {
          type: { in: ["IN", "OUT"] },
          commission: { gt: new Prisma.Decimal(0) },
          createdAt: { gte: sixMonthsStart, lt: nextMonthStart },
        },
        select: {
          commission: true,
          exchangeRate: true,
          createdAt: true,
          bankAccount: { select: { currency: true } },
        },
      }),
      prisma.expense.findMany({
        where: { expenseDate: { gte: sixMonthsStart, lt: nextMonthStart } },
        select: { amountUsd: true, expenseDate: true },
      }),
      prisma.product.findMany({
        where: {
          active: true,
          type: { not: "SERVICE" },
        },
        orderBy: [{ stock: "asc" }, { name: "asc" }],
        take: 100,
        select: { id: true, name: true, stock: true, safetyStock: true, unit: true, category: true },
      }),
      prisma.pendingAccount.findMany({
        where: {
          status: { in: ["PENDING", "PARTIAL"] },
          dueDate: { not: null, lt: expiringLimit },
        },
        orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
        select: {
          id: true,
          number: true,
          type: true,
          subjectName: true,
          note: true,
          balanceUsd: true,
          dueDate: true,
          customer: { select: { name: true } },
          sale: { select: { number: true } },
        },
      }),
    ]);

    const currentMonthSales = sales6m.filter(
      (s) => s.createdAt >= currentMonthStart && s.createdAt < nextMonthStart,
    );
    const prevMonthSales = sales6m.filter(
      (s) => s.createdAt >= prevMonthStart && s.createdAt < currentMonthStart,
    );
    const dailyOrdersCount = currentMonthSales.filter(
      (s) => s.createdAt >= todayStart && s.createdAt < tomorrowStart,
    ).length;

    const currentRevenue = currentMonthSales.reduce((acc, s) => acc + Number(s.totalUsd), 0);
    const prevRevenue = prevMonthSales.reduce((acc, s) => acc + Number(s.totalUsd), 0);
    const currentTicket = currentMonthSales.length > 0 ? currentRevenue / currentMonthSales.length : 0;
    const prevTicket = prevMonthSales.length > 0 ? prevRevenue / prevMonthSales.length : 0;

    // Buckets últimos 6 meses
    const monthBuckets = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(Date.UTC(year, month - 5 + i, 1));
      return {
        key: `${d.getUTCFullYear()}-${d.getUTCMonth()}`,
        label: MONTH_LABELS[d.getUTCMonth()],
        revenue: 0,
        costs: 0,
        expenses: 0,
      };
    });
    const bucketByKey = new Map(monthBuckets.map((b) => [b.key, b]));

    for (const s of sales6m) {
      const bucket = bucketByKey.get(`${s.createdAt.getUTCFullYear()}-${s.createdAt.getUTCMonth()}`);
      if (bucket) bucket.revenue += Number(s.totalUsd);
    }
    for (const c of saleCosts6m) {
      if (c.unitCostUsd === null) continue;
      const bucket = bucketByKey.get(`${c.createdAt.getUTCFullYear()}-${c.createdAt.getUTCMonth()}`);
      if (bucket) bucket.costs += Number(c.quantity) * Number(c.unitCostUsd);
    }
    for (const m of commissions6m) {
      const bucket = bucketByKey.get(`${m.createdAt.getUTCFullYear()}-${m.createdAt.getUTCMonth()}`);
      if (!bucket) continue;
      if (m.bankAccount.currency === "USD") {
        bucket.expenses += Number(m.commission);
      } else {
        const rate = m.exchangeRate && m.exchangeRate.gt(0) ? m.exchangeRate : fallbackRate;
        if (rate) bucket.expenses += Number(m.commission.div(rate));
      }
    }
    for (const e of expenses6m) {
      const bucket = bucketByKey.get(`${e.expenseDate.getUTCFullYear()}-${e.expenseDate.getUTCMonth()}`);
      if (bucket) bucket.expenses += Number(e.amountUsd);
    }

    const lowStockProducts = candidateLowStockProducts
      .filter((p) => {
        const threshold = p.safetyStock.gt(0) ? Number(p.safetyStock) : LOW_STOCK_THRESHOLD;
        return Number(p.stock) <= threshold;
      })
      .slice(0, 10);

    const chart = monthBuckets.map((b) => ({
      label: b.label,
      revenue: Number(b.revenue.toFixed(2)),
      netProfit: Number((b.revenue - b.costs - b.expenses).toFixed(2)),
    }));

    const currentBucket = monthBuckets[5];
    const prevBucket = monthBuckets[4];
    const currentNetProfit = currentBucket.revenue - currentBucket.costs - currentBucket.expenses;
    const prevNetProfit = prevBucket.revenue - prevBucket.costs - prevBucket.expenses;

    // Top 3 productos vendidos del mes (re-consultado solo si hay ventas del tenant este mes)
    let scopedItems: { productId: string | null; productName: string; unit: string; quantity: Prisma.Decimal; subtotalUsd: Prisma.Decimal }[] = [];
    if (currentMonthSales.length > 0) {
      scopedItems = await prisma.saleItem.findMany({
        where: { saleId: { in: currentMonthSales.map((s) => s.id) } },
        select: { productId: true, productName: true, unit: true, quantity: true, subtotalUsd: true },
      });
    }

    const topMap = new Map<string, { name: string; unit: string; quantity: number; totalUsd: number }>();
    for (const item of scopedItems) {
      const key = item.productId ?? item.productName;
      const prev = topMap.get(key) ?? {
        name: item.productName,
        unit: item.unit,
        quantity: 0,
        totalUsd: 0,
      };
      prev.quantity += Number(item.quantity);
      prev.totalUsd += Number(item.subtotalUsd);
      topMap.set(key, prev);
    }
    const topProducts = [...topMap.values()]
      .sort((a, b) => b.totalUsd - a.totalUsd || b.quantity - a.quantity)
      .slice(0, 3)
      .map((item) => ({
        name: item.name,
        unit: item.unit,
        quantity: Number(item.quantity.toFixed(3)),
        totalUsd: item.totalUsd.toFixed(2),
      }));

    const mapPending = (account: (typeof expiringAccounts)[number]) => {
      const due = account.dueDate ? new Date(account.dueDate) : todayStart;
      const daysRemaining = Math.floor((due.getTime() - todayStart.getTime()) / 86_400_000);
      const baseTitle =
        account.type === "RECEIVABLE"
          ? account.customer?.name || account.subjectName || "Cliente"
          : account.subjectName || "Proveedor";
      const ref = account.sale
        ? `Factura #${String(account.sale.number).padStart(4, "0")}`
        : account.note || `Cuenta #${account.number}`;
      return {
        id: account.id,
        title: `${baseTitle}: ${ref}`,
        balanceUsd: account.balanceUsd.toFixed(2),
        dueDate: account.dueDate ? account.dueDate.toISOString().slice(0, 10) : null,
        daysRemaining,
      };
    };

    const expiringPayables = expiringAccounts
      .filter((a) => a.type === "PAYABLE")
      .slice(0, 8)
      .map(mapPending);
    const expiringReceivables = expiringAccounts
      .filter((a) => a.type === "RECEIVABLE")
      .slice(0, 8)
      .map(mapPending);

    return Response.json(
      {
        userName: user.fullName,
        monthLabel: `${MONTH_LABELS[month]} ${year}`,
        kpis: {
          monthlyRevenueUsd: currentRevenue.toFixed(2),
          revenueDeltaPct: pctDelta(currentRevenue, prevRevenue),
          averageTicketUsd: currentTicket.toFixed(2),
          ticketDeltaPct: pctDelta(currentTicket, prevTicket),
          dailyOrdersCount,
          monthlyOrdersCount: currentMonthSales.length,
          monthlyNetProfitUsd: currentNetProfit.toFixed(2),
          profitDeltaPct: pctDelta(currentNetProfit, prevNetProfit),
        },
        lowStockThreshold: LOW_STOCK_THRESHOLD,
        expiringDaysAhead: EXPIRING_DAYS_AHEAD,
        lowStockProducts: lowStockProducts.map((p) => ({
          id: p.id,
          name: p.name,
          stock: p.stock.toString(),
          unit: p.unit,
          category: p.category,
        })),
        topProducts,
        expiringPayables,
        expiringReceivables,
        chart,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("GET /api/dashboard failed", error);
    return Response.json({ error: "No se pudo cargar el panel de inicio." }, { status: 500 });
  }
}
