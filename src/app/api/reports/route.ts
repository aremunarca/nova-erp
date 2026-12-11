import { Prisma } from "@/generated/prisma/client";
import { databaseNotConfigured } from "@/lib/api-error";
import { fetchBcvRate } from "@/lib/bcv-rate";
import { guardSession } from "@/lib/http";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";
import { z } from "zod";

const dateTimeParamSchema = z
  .string()
  .trim()
  .refine((value) => {
    const parsed = new Date(value.length === 10 ? `${value}T00:00:00.000Z` : value);
    return Number.isFinite(parsed.getTime());
  });

const querySchema = z.object({
  from: dateTimeParamSchema.optional(),
  to: dateTimeParamSchema.optional(),
});

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: "Efectivo",
  TRANSFER: "Transferencia",
  PAGO_MOVIL: "Pago Móvil",
  ZELLE: "Zelle",
  CARD: "Tarjeta / Punto",
  OTHER: "Otro",
};

function parseRangeStart(value: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T00:00:00.000Z`);
  }
  return new Date(value);
}

function parseRangeEnd(value: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(new Date(`${value}T00:00:00.000Z`).getTime() + 86_400_000);
  }
  return new Date(new Date(value).getTime() + 60_000);
}

export async function GET(request: Request) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }
  const denied = await guardSession(request);
  if (denied) return denied;

  const parsed = querySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams.entries()),
  );
  if (!parsed.success) {
    return Response.json({ error: "Las fechas del reporte no son válidas." }, { status: 400 });
  }

  const now = new Date();
  const defaultFrom = `${new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
    .toISOString()
    .slice(0, 10)}T00:00`;
  const defaultTo = `${now.toISOString().slice(0, 10)}T23:59`;

  const fromStr = parsed.data.from ?? defaultFrom;
  const toStr = parsed.data.to ?? defaultTo;

  const fromDate = parseRangeStart(fromStr);
  const toExclusive = parseRangeEnd(toStr);

  if (fromDate >= toExclusive) {
    return Response.json(
      { error: "La fecha inicial no puede ser mayor que la fecha final." },
      { status: 400 },
    );
  }

  let bcvRate: string | null = null;
  try {
    bcvRate = (await fetchBcvRate()).rate;
  } catch {
    bcvRate = null;
  }

  try {
    const { prisma } = await getRequestTenantPrisma(request);

    const [bankAccounts, bankMovements, expenses, sales, saleCosts, products, inventoryMovements] =
      await Promise.all([
        prisma.bankAccount.findMany({
          where: { active: true },
          orderBy: [{ name: "asc" }],
          select: {
            id: true,
            name: true,
            bankName: true,
            currency: true,
            balance: true,
          },
        }),
        prisma.bankMovement.findMany({
          where: {
            createdAt: { gte: fromDate, lt: toExclusive },
          },
          select: {
            bankAccountId: true,
            type: true,
            amount: true,
            commission: true,
            exchangeRate: true,
            bankAccount: { select: { currency: true } },
          },
        }),
        prisma.expense.findMany({
          where: { expenseDate: { gte: fromDate, lt: toExclusive } },
          select: { amountUsd: true },
        }),
        prisma.sale.findMany({
          where: {
            createdAt: { gte: fromDate, lt: toExclusive },
          },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            number: true,
            channel: true,
            paymentCondition: true,
            exchangeRate: true,
            totalUsd: true,
            totalBs: true,
            createdAt: true,
            customer: { select: { name: true } },
            _count: { select: { items: true } },
            payments: {
              select: {
                method: true,
                currency: true,
                amount: true,
              },
            },
          },
        }),
        prisma.inventoryMovement.findMany({
          where: {
            saleId: { not: null },
            type: "OUT",
            createdAt: { gte: fromDate, lt: toExclusive },
          },
          select: {
            saleId: true,
            quantity: true,
            unitCostUsd: true,
          },
        }),
        prisma.product.findMany({
          where: { active: true },
          orderBy: [{ name: "asc" }],
          select: {
            id: true,
            sku: true,
            name: true,
            category: true,
            type: true,
            unit: true,
            stock: true,
            costUsd: true,
            priceUsd: true,
          },
        }),
        prisma.inventoryMovement.findMany({
          where: {
            createdAt: { gte: fromDate, lt: toExclusive },
          },
          select: {
            productId: true,
            type: true,
            quantity: true,
          },
        }),
      ]);

    const fallbackRate = bcvRate && Number(bcvRate) > 0 ? new Prisma.Decimal(bcvRate) : null;

    // 1. Reporte de Cuentas + Gastos financieros
    const movementsByAccount = new Map<string, typeof bankMovements>();
    let financialExpensesUsd = expenses.reduce(
      (sum, e) => sum.plus(e.amountUsd),
      new Prisma.Decimal(0),
    );

    for (const m of bankMovements) {
      const list = movementsByAccount.get(m.bankAccountId) ?? [];
      list.push(m);
      movementsByAccount.set(m.bankAccountId, list);

      if ((m.type === "IN" || m.type === "OUT") && m.commission.gt(0)) {
        if (m.bankAccount.currency === "USD") {
          financialExpensesUsd = financialExpensesUsd.plus(m.commission);
        } else {
          const rate = m.exchangeRate && m.exchangeRate.gt(0) ? m.exchangeRate : fallbackRate;
          if (rate) {
            financialExpensesUsd = financialExpensesUsd.plus(m.commission.div(rate));
          }
        }
      }
    }

    let totalInflowsUsd = new Prisma.Decimal(0);
    let totalOutflowsUsd = new Prisma.Decimal(0);

    const accountReports = bankAccounts.map((account) => {
      const list = movementsByAccount.get(account.id) ?? [];
      let inNative = new Prisma.Decimal(0);
      let outNative = new Prisma.Decimal(0);
      let inUsd = new Prisma.Decimal(0);
      let outUsd = new Prisma.Decimal(0);

      for (const m of list) {
        const isIn = m.type === "IN" || m.type === "TRANSFER_IN";
        const isOut = m.type === "OUT" || m.type === "TRANSFER_OUT";
        const rate = m.exchangeRate && m.exchangeRate.gt(0) ? m.exchangeRate : fallbackRate;

        if (isIn) {
          inNative = inNative.plus(m.amount);
          if (account.currency === "USD") {
            inUsd = inUsd.plus(m.amount);
          } else if (rate) {
            inUsd = inUsd.plus(m.amount.div(rate));
          }
          if (m.commission.gt(0)) {
            outNative = outNative.plus(m.commission);
            if (account.currency === "USD") {
              outUsd = outUsd.plus(m.commission);
            } else if (rate) {
              outUsd = outUsd.plus(m.commission.div(rate));
            }
          }
        } else if (isOut) {
          const totalOut = m.amount.plus(m.commission);
          outNative = outNative.plus(totalOut);
          if (account.currency === "USD") {
            outUsd = outUsd.plus(totalOut);
          } else if (rate) {
            outUsd = outUsd.plus(totalOut.div(rate));
          }
        }
      }

      const diffNative = inNative.minus(outNative);
      const diffUsd = inUsd.minus(outUsd);
      totalInflowsUsd = totalInflowsUsd.plus(inUsd);
      totalOutflowsUsd = totalOutflowsUsd.plus(outUsd);

      return {
        id: account.id,
        name: account.name,
        bankName: account.bankName,
        currency: account.currency,
        inflowsNative: inNative.toFixed(2),
        outflowsNative: outNative.toFixed(2),
        differenceNative: diffNative.toFixed(2),
        inflowsUsd: inUsd.toFixed(2),
        outflowsUsd: outUsd.toFixed(2),
        differenceUsd: diffUsd.toFixed(2),
        balance: account.balance.toFixed(2),
      };
    });

    // 2. Costos por venta + Reporte de Pedidos
    const costBySaleId = new Map<string, Prisma.Decimal>();
    for (const mov of saleCosts) {
      if (!mov.saleId || mov.unitCostUsd === null) continue;
      const prev = costBySaleId.get(mov.saleId) ?? new Prisma.Decimal(0);
      costBySaleId.set(mov.saleId, prev.plus(mov.quantity.mul(mov.unitCostUsd)));
    }

    let ordersTotalUsd = new Prisma.Decimal(0);
    let ordersTotalCostUsd = new Prisma.Decimal(0);
    let ordersTotalBs = new Prisma.Decimal(0);
    let ordersCashUsd = new Prisma.Decimal(0);
    let ordersCreditUsd = new Prisma.Decimal(0);

    const orderRows = sales.map((sale) => {
      const saleCost = costBySaleId.get(sale.id) ?? new Prisma.Decimal(0);
      ordersTotalUsd = ordersTotalUsd.plus(sale.totalUsd);
      ordersTotalCostUsd = ordersTotalCostUsd.plus(saleCost);
      ordersTotalBs = ordersTotalBs.plus(sale.totalBs);
      if (sale.paymentCondition === "CREDIT") {
        ordersCreditUsd = ordersCreditUsd.plus(sale.totalUsd);
      } else {
        ordersCashUsd = ordersCashUsd.plus(sale.totalUsd);
      }

      const rate = sale.exchangeRate.gt(0) ? sale.exchangeRate : fallbackRate;
      const collectedUsd = sale.payments.reduce((acc, p) => {
        if (p.currency === "USD") return acc.plus(p.amount);
        return rate ? acc.plus(p.amount.div(rate)) : acc;
      }, new Prisma.Decimal(0));

      const methodsLabel =
        sale.payments.length > 0
          ? Array.from(
              new Set(
                sale.payments.map(
                  (p) => `${PAYMENT_METHOD_LABELS[p.method] ?? p.method} (${p.currency})`,
                ),
              ),
            ).join(" + ")
          : sale.paymentCondition === "CREDIT"
            ? "Crédito"
            : "—";

      return {
        id: sale.id,
        number: sale.number,
        customerName: sale.customer?.name ?? "Sin cliente",
        channel: sale.channel,
        paymentCondition: sale.paymentCondition,
        paymentMethods: methodsLabel,
        itemsCount: sale._count.items,
        costUsd: saleCost.toFixed(2),
        totalUsd: sale.totalUsd.toFixed(2),
        collectedUsd: collectedUsd.toFixed(2),
        totalBs: sale.totalBs.toFixed(2),
        createdAt: sale.createdAt.toISOString(),
      };
    });

    const ordersGrossProfit = ordersTotalUsd.minus(ordersTotalCostUsd);
    const ordersNetProfit = ordersGrossProfit.minus(financialExpensesUsd);

    // 3. Reporte por Métodos de Pago
    const paymentMethodMap = new Map<
      string,
      {
        method: string;
        label: string;
        currency: "USD" | "VES";
        count: number;
        inflowsNative: Prisma.Decimal;
        inflowsUsd: Prisma.Decimal;
      }
    >();

    for (const sale of sales) {
      const rate = sale.exchangeRate.gt(0) ? sale.exchangeRate : fallbackRate;
      for (const p of sale.payments) {
        const key = `${p.method}:${p.currency}`;
        const prev = paymentMethodMap.get(key) ?? {
          method: p.method,
          label: PAYMENT_METHOD_LABELS[p.method] ?? p.method,
          currency: p.currency,
          count: 0,
          inflowsNative: new Prisma.Decimal(0),
          inflowsUsd: new Prisma.Decimal(0),
        };
        prev.count += 1;
        prev.inflowsNative = prev.inflowsNative.plus(p.amount);
        if (p.currency === "USD") {
          prev.inflowsUsd = prev.inflowsUsd.plus(p.amount);
        } else if (rate) {
          prev.inflowsUsd = prev.inflowsUsd.plus(p.amount.div(rate));
        }
        paymentMethodMap.set(key, prev);
      }
    }

    const paymentMethodRows = [...paymentMethodMap.values()]
      .sort((a, b) => Number(b.inflowsUsd.minus(a.inflowsUsd)))
      .map((entry) => ({
        method: entry.method,
        label: entry.label,
        currency: entry.currency,
        count: entry.count,
        inflowsNative: entry.inflowsNative.toFixed(2),
        outflowsNative: "0.00",
        netNative: entry.inflowsNative.toFixed(2),
        inflowsUsd: entry.inflowsUsd.toFixed(2),
        outflowsUsd: "0.00",
        netUsd: entry.inflowsUsd.toFixed(2),
      }));

    const paymentMethodsTotalUsd = paymentMethodRows.reduce(
      (sum, item) => sum.plus(item.inflowsUsd),
      new Prisma.Decimal(0),
    );

    // 4. Reporte de Inventario (Entradas, Salidas, Diferencia, Total)
    const invStatsByProduct = new Map<
      string,
      { inflows: Prisma.Decimal; outflows: Prisma.Decimal }
    >();
    for (const m of inventoryMovements) {
      const entry = invStatsByProduct.get(m.productId) ?? {
        inflows: new Prisma.Decimal(0),
        outflows: new Prisma.Decimal(0),
      };
      if (m.type === "IN" || m.type === "PRODUCTION") {
        entry.inflows = entry.inflows.plus(m.quantity);
      } else if (m.type === "OUT") {
        entry.outflows = entry.outflows.plus(m.quantity);
      }
      invStatsByProduct.set(m.productId, entry);
    }

    let inventoryCostUsd = new Prisma.Decimal(0);
    let inventoryRetailUsd = new Prisma.Decimal(0);
    let lowStockCount = 0;
    let outOfStockCount = 0;

    const inventoryRows = products.map((product) => {
      const stockNum = Number(product.stock);
      if (product.type !== "SERVICE") {
        if (stockNum <= 0) outOfStockCount += 1;
        else if (stockNum <= 5) lowStockCount += 1;
      }
      const stats = invStatsByProduct.get(product.id) ?? {
        inflows: new Prisma.Decimal(0),
        outflows: new Prisma.Decimal(0),
      };
      const diff = stats.inflows.minus(stats.outflows);
      const totalCost = product.stock.mul(product.costUsd);
      const totalRetail = product.stock.mul(product.priceUsd);
      inventoryCostUsd = inventoryCostUsd.plus(totalCost);
      inventoryRetailUsd = inventoryRetailUsd.plus(totalRetail);

      return {
        id: product.id,
        sku: product.sku,
        name: product.name,
        category: product.category,
        type: product.type,
        unit: product.unit,
        inflows: stats.inflows.toString(),
        outflows: stats.outflows.toString(),
        difference: diff.toString(),
        stock: product.stock.toString(),
        costUsd: product.costUsd.toFixed(2),
        priceUsd: product.priceUsd.toFixed(2),
        totalCostUsd: totalCost.toFixed(2),
        totalRetailUsd: totalRetail.toFixed(2),
      };
    });

    return Response.json(
      {
        from: fromStr,
        to: toStr,
        exchangeRate: bcvRate,
        accounts: {
          items: accountReports,
          totals: {
            inflowsUsd: totalInflowsUsd.toFixed(2),
            outflowsUsd: totalOutflowsUsd.toFixed(2),
            differenceUsd: totalInflowsUsd.minus(totalOutflowsUsd).toFixed(2),
          },
        },
        orders: {
          items: orderRows,
          summary: {
            count: orderRows.length,
            totalUsd: ordersTotalUsd.toFixed(2),
            totalCostUsd: ordersTotalCostUsd.toFixed(2),
            financialExpensesUsd: financialExpensesUsd.toFixed(2),
            grossProfitUsd: ordersGrossProfit.toFixed(2),
            netProfitUsd: ordersNetProfit.toFixed(2),
            totalBs: ordersTotalBs.toFixed(2),
            cashUsd: ordersCashUsd.toFixed(2),
            creditUsd: ordersCreditUsd.toFixed(2),
          },
        },
        paymentMethods: {
          items: paymentMethodRows,
          totals: {
            inflowsUsd: paymentMethodsTotalUsd.toFixed(2),
            outflowsUsd: "0.00",
            netUsd: paymentMethodsTotalUsd.toFixed(2),
          },
        },
        inventory: {
          items: inventoryRows,
          summary: {
            totalProducts: inventoryRows.length,
            lowStockCount,
            outOfStockCount,
            totalCostUsd: inventoryCostUsd.toFixed(2),
            totalRetailUsd: inventoryRetailUsd.toFixed(2),
          },
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("GET /api/reports failed", error);
    return Response.json({ error: "No se pudo cargar el reporte." }, { status: 500 });
  }
}
