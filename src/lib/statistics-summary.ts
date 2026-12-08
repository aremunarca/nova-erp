import { Prisma } from "@/generated/prisma/client";

type PaymentMethod = "CASH" | "CARD" | "TRANSFER";
type Currency = "USD" | "VES";
type DecimalValue = string | { toString(): string };

export type StatisticsInput = {
  from: Date;
  toExclusive: Date;
  comparisonFrom: Date;
  sales: {
    id: string;
    number: number;
    createdAt: Date;
    exchangeRate: DecimalValue;
    totalUsd: DecimalValue;
    items: {
      productId: string | null;
      productName: string;
      sku: string | null;
      quantity: DecimalValue;
      subtotalUsd: DecimalValue;
      category: string | null;
      productType: string | null;
    }[];
    payments: { method: PaymentMethod; currency: Currency; amount: DecimalValue }[];
  }[];
  productCosts: {
    saleId: string | null;
    productId: string;
    createdAt: Date;
    quantity: DecimalValue;
    unitCostUsd: DecimalValue | null;
  }[];
  commissions: {
    createdAt: Date;
    currency: Currency;
    commission: DecimalValue;
    exchangeRate: DecimalValue | null;
  }[];
  products: {
    id: string;
    name: string;
    sku: string | null;
    category: string | null;
    type: string;
    stock: DecimalValue;
    costUsd: DecimalValue;
  }[];
  payables: {
    number: number;
    subjectName: string | null;
    note: string | null;
    balanceUsd: DecimalValue;
    dueDate: Date | null;
  }[];
};

const DAY_MS = 86_400_000;
const ROUNDING = Prisma.Decimal.ROUND_HALF_UP;

function decimal(value: DecimalValue) {
  return new Prisma.Decimal(value.toString());
}

function money(value: Prisma.Decimal) {
  return value.toDecimalPlaces(2, ROUNDING).toFixed(2);
}

function quantity(value: Prisma.Decimal) {
  return value.toDecimalPlaces(3, ROUNDING).toFixed(3);
}

function percent(value: Prisma.Decimal) {
  return value.toDecimalPlaces(2, ROUNDING).toFixed(2);
}

function rangeContains(date: Date, from: Date, toExclusive: Date) {
  return date >= from && date < toExclusive;
}

function percentChange(current: Prisma.Decimal, previous: Prisma.Decimal) {
  if (previous.isZero()) return current.isZero() ? "0.00" : null;
  return percent(current.minus(previous).div(previous).mul(100));
}

function paymentUsd(
  payments: StatisticsInput["sales"][number]["payments"],
  exchangeRate: DecimalValue,
) {
  return payments.reduce((total, payment) => {
    const amount = decimal(payment.amount);
    const amountUsd =
      payment.currency === "VES"
        ? amount.div(decimal(exchangeRate)).toDecimalPlaces(2, ROUNDING)
        : amount;
    return total.plus(amountUsd);
  }, new Prisma.Decimal(0));
}

function bucketDefinitions(from: Date, toExclusive: Date) {
  const dayCount = Math.ceil((toExclusive.getTime() - from.getTime()) / DAY_MS);
  const daily = dayCount <= 31;
  const buckets: { key: string; label: string }[] = [];

  if (daily) {
    for (let time = from.getTime(); time < toExclusive.getTime(); time += DAY_MS) {
      const date = new Date(time);
      buckets.push({
        key: date.toISOString().slice(0, 10),
        label: new Intl.DateTimeFormat("es-VE", {
          day: "2-digit",
          month: "short",
          timeZone: "UTC",
        }).format(date),
      });
    }
    return buckets;
  }

  const cursor = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1));
  while (cursor < toExclusive) {
    const year = cursor.getUTCFullYear();
    const month = String(cursor.getUTCMonth() + 1).padStart(2, "0");
    buckets.push({
      key: `${year}-${month}`,
      label: new Intl.DateTimeFormat("es-VE", {
        month: "short",
        ...(toExclusive.getUTCFullYear() - from.getUTCFullYear() > 0 && { year: "2-digit" }),
        timeZone: "UTC",
      }).format(cursor),
    });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return buckets;
}

function bucketKey(date: Date, daily: boolean) {
  return daily
    ? date.toISOString().slice(0, 10)
    : `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function productKey(productId: string | null, sku: string | null, name: string) {
  return productId ?? `unlinked:${sku ?? ""}:${name}`;
}

function getPaymentMethodLabel(method: PaymentMethod) {
  switch (method) {
    case "CASH":
      return "Efectivo";
    case "CARD":
      return "Tarjeta";
    case "TRANSFER":
      return "Transferencia";
  }
}

export function calculateStatistics(input: StatisticsInput) {
  const previousToExclusive = input.from;
  const currentSales = input.sales.filter((sale) =>
    rangeContains(sale.createdAt, input.from, input.toExclusive),
  );
  const previousSales = input.sales.filter((sale) =>
    rangeContains(sale.createdAt, input.comparisonFrom, previousToExclusive),
  );
  const salesById = new Map(input.sales.map((sale) => [sale.id, sale]));
  const costBySale = new Map<string, Prisma.Decimal>();
  const costBySaleProduct = new Map<string, Prisma.Decimal>();
  let currentProductCosts = new Prisma.Decimal(0);
  let previousProductCosts = new Prisma.Decimal(0);
  let uncostedMovements = 0;

  for (const movement of input.productCosts) {
    const isCurrent = rangeContains(movement.createdAt, input.from, input.toExclusive);
    const isPrevious = rangeContains(movement.createdAt, input.comparisonFrom, previousToExclusive);
    if (!isCurrent && !isPrevious) continue;

    if (!movement.saleId || !salesById.has(movement.saleId)) continue;
    if (movement.unitCostUsd === null) {
      if (isCurrent) uncostedMovements += 1;
      continue;
    }

    const cost = decimal(movement.quantity).mul(decimal(movement.unitCostUsd));
    const saleCost = costBySale.get(movement.saleId) ?? new Prisma.Decimal(0);
    costBySale.set(movement.saleId, saleCost.plus(cost));
    const saleProductKey = `${movement.saleId}:${movement.productId}`;
    const productCost = costBySaleProduct.get(saleProductKey) ?? new Prisma.Decimal(0);
    costBySaleProduct.set(saleProductKey, productCost.plus(cost));

    if (isCurrent) currentProductCosts = currentProductCosts.plus(cost);
    if (isPrevious) previousProductCosts = previousProductCosts.plus(cost);
  }

  const commissionByDay = new Map<string, Prisma.Decimal>();
  let currentCommissions = new Prisma.Decimal(0);
  let previousCommissions = new Prisma.Decimal(0);
  let unconvertedCommissions = 0;

  for (const movement of input.commissions) {
    const isCurrent = rangeContains(movement.createdAt, input.from, input.toExclusive);
    const isPrevious = rangeContains(movement.createdAt, input.comparisonFrom, previousToExclusive);
    if (!isCurrent && !isPrevious) continue;

    let amountUsd = decimal(movement.commission);
    if (movement.currency === "VES") {
      if (!movement.exchangeRate || decimal(movement.exchangeRate).lte(0)) {
        if (isCurrent) unconvertedCommissions += 1;
        continue;
      }
      amountUsd = amountUsd.div(decimal(movement.exchangeRate));
    }

    if (isCurrent) {
      currentCommissions = currentCommissions.plus(amountUsd);
      const key = movement.createdAt.toISOString().slice(0, 10);
      commissionByDay.set(key, (commissionByDay.get(key) ?? new Prisma.Decimal(0)).plus(amountUsd));
    }
    if (isPrevious) previousCommissions = previousCommissions.plus(amountUsd);
  }

  function summarize(
    sales: typeof currentSales,
    productCosts: Prisma.Decimal,
    financialExpenses: Prisma.Decimal,
  ) {
    const revenue = sales.reduce(
      (total, sale) => total.plus(decimal(sale.totalUsd)),
      new Prisma.Decimal(0),
    );
    const grossProfit = revenue.minus(productCosts);
    const marginPct = revenue.isZero()
      ? new Prisma.Decimal(0)
      : grossProfit.div(revenue).mul(100);

    return {
      orders: sales.length,
      revenue,
      averageTicket: sales.length ? revenue.div(sales.length) : new Prisma.Decimal(0),
      productCosts,
      grossProfit,
      financialExpenses,
      netProfit: grossProfit.minus(financialExpenses),
      marginPct,
    };
  }

  const current = summarize(currentSales, currentProductCosts, currentCommissions);
  const previous = summarize(previousSales, previousProductCosts, previousCommissions);
  const currentDays = Math.max(
    1,
    Math.ceil((input.toExclusive.getTime() - input.from.getTime()) / DAY_MS),
  );
  const buckets = bucketDefinitions(input.from, input.toExclusive);
  const daily = currentDays <= 31;
  const trendByKey = new Map(
    buckets.map((bucket) => [
      bucket.key,
      {
        ...bucket,
        revenue: new Prisma.Decimal(0),
        productCosts: new Prisma.Decimal(0),
        financialExpenses: new Prisma.Decimal(0),
        orders: 0,
      },
    ]),
  );

  for (const sale of currentSales) {
    const entry = trendByKey.get(bucketKey(sale.createdAt, daily));
    if (entry) {
      entry.revenue = entry.revenue.plus(decimal(sale.totalUsd));
      entry.orders += 1;
    }
  }

  for (const movement of input.productCosts) {
    if (
      !rangeContains(movement.createdAt, input.from, input.toExclusive) ||
      !movement.saleId ||
      !salesById.has(movement.saleId) ||
      movement.unitCostUsd === null
    ) {
      continue;
    }
    const entry = trendByKey.get(bucketKey(movement.createdAt, daily));
    if (entry) {
      entry.productCosts = entry.productCosts.plus(
        decimal(movement.quantity).mul(decimal(movement.unitCostUsd)),
      );
    }
  }

  for (const [date, amount] of commissionByDay) {
    const entry = trendByKey.get(daily ? date : date.slice(0, 7));
    if (entry) entry.financialExpenses = entry.financialExpenses.plus(amount);
  }

  const categoryTotals = new Map<
    string,
    { units: Prisma.Decimal; revenue: Prisma.Decimal }
  >();
  const productTotals = new Map<
    string,
    {
      id: string;
      name: string;
      sku: string | null;
      category: string;
      type: string;
      units: Prisma.Decimal;
      revenue: Prisma.Decimal;
      costs: Prisma.Decimal;
    }
  >();
  const activeProducts = new Map(input.products.map((product) => [product.id, product]));

  for (const product of input.products) {
    productTotals.set(product.id, {
      id: product.id,
      name: product.name,
      sku: product.sku,
      category: product.category ?? "Sin categoría",
      type: product.type,
      units: new Prisma.Decimal(0),
      revenue: new Prisma.Decimal(0),
      costs: new Prisma.Decimal(0),
    });
  }

  const paymentTotals = new Map<
    PaymentMethod,
    { amount: Prisma.Decimal; count: number }
  >();
  let paidRevenue = new Prisma.Decimal(0);
  let pendingRevenue = new Prisma.Decimal(0);
  const categoryUnits = new Map<string, Prisma.Decimal>();

  for (const sale of currentSales) {
    let paidForSale = new Prisma.Decimal(0);
    for (const payment of sale.payments) {
      const paymentAmount = paymentUsd([payment], sale.exchangeRate);
      paidForSale = paidForSale.plus(paymentAmount);
      const aggregate = paymentTotals.get(payment.method) ?? {
        amount: new Prisma.Decimal(0),
        count: 0,
      };
      aggregate.amount = aggregate.amount.plus(paymentAmount);
      aggregate.count += 1;
      paymentTotals.set(payment.method, aggregate);
    }

    const total = decimal(sale.totalUsd);
    if (paidForSale.gt(total)) paidForSale = total;
    paidRevenue = paidRevenue.plus(paidForSale);
    pendingRevenue = pendingRevenue.plus(total.minus(paidForSale));

    for (const item of sale.items) {
      const category = item.category ?? "Sin categoría";
      const units = decimal(item.quantity);
      const revenue = decimal(item.subtotalUsd);
      const categoryAggregate = categoryTotals.get(category) ?? {
        units: new Prisma.Decimal(0),
        revenue: new Prisma.Decimal(0),
      };
      categoryAggregate.units = categoryAggregate.units.plus(units);
      categoryAggregate.revenue = categoryAggregate.revenue.plus(revenue);
      categoryTotals.set(category, categoryAggregate);
      categoryUnits.set(category, (categoryUnits.get(category) ?? new Prisma.Decimal(0)).plus(units));

      const key = productKey(item.productId, item.sku, item.productName);
      const inventoryProduct = item.productId ? activeProducts.get(item.productId) : undefined;
      const aggregate =
        productTotals.get(key) ??
        {
          id: item.productId ?? key,
          name: item.productName,
          sku: item.sku,
          category,
          type: item.productType ?? "GOODS",
          units: new Prisma.Decimal(0),
          revenue: new Prisma.Decimal(0),
          costs: new Prisma.Decimal(0),
        };
      aggregate.units = aggregate.units.plus(units);
      aggregate.revenue = aggregate.revenue.plus(revenue);
      if (item.productId) {
        aggregate.costs = aggregate.costs.plus(
          costBySaleProduct.get(`${sale.id}:${item.productId}`) ?? new Prisma.Decimal(0),
        );
      }
      if (inventoryProduct?.category) aggregate.category = inventoryProduct.category;
      productTotals.set(key, aggregate);
    }
  }

  const productStats = Array.from(productTotals.values())
    .map((product) => {
      const inventoryProduct = activeProducts.get(product.id);
      const stock = inventoryProduct ? decimal(inventoryProduct.stock) : new Prisma.Decimal(0);
      const unitsPerDay = product.units.div(currentDays);
      const daysRemaining =
        unitsPerDay.gt(0) && inventoryProduct
          ? stock.div(unitsPerDay).toDecimalPlaces(1, ROUNDING).toFixed(1)
          : null;
      const profit = product.revenue.minus(product.costs);

      return {
        id: product.id,
        name: product.name,
        sku: product.sku,
        category: product.category,
        type: product.type,
        stock: quantity(stock),
        unitsSold: quantity(product.units),
        unitsPerDay: quantity(unitsPerDay),
        daysRemaining,
        revenueUsd: money(product.revenue),
        productCostsUsd: money(product.costs),
        profitUsd: money(profit),
        marginPct: percent(
          product.revenue.isZero()
            ? new Prisma.Decimal(0)
            : profit.div(product.revenue).mul(100),
        ),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "es"));

  const bestProducts = productStats
    .filter((product) => Number(product.unitsSold) > 0)
    .sort((a, b) => Number(b.unitsSold) - Number(a.unitsSold))
    .slice(0, 10);
  const leastProducts = productStats
    .filter((product) => Number(product.unitsSold) > 0)
    .sort((a, b) => Number(a.unitsSold) - Number(b.unitsSold))
    .slice(0, 10);
  const activeProductStats = productStats.filter((product) => activeProducts.has(product.id));
  const lowStockCandidates = activeProductStats
    .filter(
      (product) =>
        product.type !== "SERVICE" &&
        (Number(product.stock) <= 0 ||
          (product.daysRemaining !== null && Number(product.daysRemaining) <= 30)),
    )
    .sort((a, b) => {
      if (Number(a.stock) <= 0 && Number(b.stock) > 0) return -1;
      if (Number(b.stock) <= 0 && Number(a.stock) > 0) return 1;
      return Number(a.daysRemaining ?? Infinity) - Number(b.daysRemaining ?? Infinity);
    });
  const lowStockProducts = lowStockCandidates.slice(0, 20);
  const inventoryValue = input.products.reduce(
    (total, product) =>
      total.plus(decimal(product.stock).mul(decimal(product.costUsd))),
    new Prisma.Decimal(0),
  );
  const noStockCount = activeProductStats.filter(
    (product) => product.type !== "SERVICE" && Number(product.stock) <= 0,
  ).length;
  const lowStockCount = lowStockCandidates.filter(
    (product) => Number(product.stock) > 0,
  ).length;
  const categories = Array.from(categoryTotals.entries())
    .map(([name, value]) => ({
      name,
      unitsSold: quantity(value.units),
      revenueUsd: money(value.revenue),
    }))
    .sort((a, b) => Number(b.unitsSold) - Number(a.unitsSold));
  const paymentMethods = Array.from(paymentTotals.entries())
    .map(([method, value]) => ({
      method,
      label: getPaymentMethodLabel(method),
      amountUsd: money(value.amount),
      payments: value.count,
    }))
    .sort((a, b) => Number(b.amountUsd) - Number(a.amountUsd));
  const trend = buckets.map((bucket) => {
    const value = trendByKey.get(bucket.key);
    const grossProfit = (value?.revenue ?? new Prisma.Decimal(0)).minus(
      value?.productCosts ?? new Prisma.Decimal(0),
    );
    const netProfit = grossProfit.minus(value?.financialExpenses ?? new Prisma.Decimal(0));

    return {
      label: bucket.label,
      revenueUsd: money(value?.revenue ?? new Prisma.Decimal(0)),
      productCostsUsd: money(value?.productCosts ?? new Prisma.Decimal(0)),
      grossProfitUsd: money(grossProfit),
      financialExpensesUsd: money(value?.financialExpenses ?? new Prisma.Decimal(0)),
      netProfitUsd: money(netProfit),
      orders: value?.orders ?? 0,
    };
  });

  return {
    summary: {
      orders: current.orders,
      revenueUsd: money(current.revenue),
      averageTicketUsd: money(current.averageTicket),
      averageProfitMarginPct: percent(current.marginPct),
      productCostsUsd: money(current.productCosts),
      grossProfitUsd: money(current.grossProfit),
      financialExpensesUsd: money(current.financialExpenses),
      netProfitUsd: money(current.netProfit),
      paidUsd: money(paidRevenue),
      pendingUsd: money(pendingRevenue),
      changes: {
        ordersPct: percentChange(
          new Prisma.Decimal(current.orders),
          new Prisma.Decimal(previous.orders),
        ),
        revenuePct: percentChange(current.revenue, previous.revenue),
        averageTicketPct: percentChange(current.averageTicket, previous.averageTicket),
        marginPoints: percent(current.marginPct.minus(previous.marginPct)),
      },
    },
    trend,
    categories: categories.slice(0, 12),
    products: productStats,
    bestProducts,
    leastProducts,
    lowStockProducts,
    inventory: {
      valueUsd: money(inventoryValue),
      trackedProducts: input.products.filter((product) => product.type !== "SERVICE").length,
      noStock: noStockCount,
      lowStock: lowStockCount,
      soldUnits: quantity(
        Array.from(categoryUnits.values()).reduce(
          (total, value) => total.plus(value),
          new Prisma.Decimal(0),
        ),
      ),
    },
    paymentMethods,
    paymentStatus: {
      paidUsd: money(paidRevenue),
      pendingUsd: money(pendingRevenue),
    },
    payables: input.payables.map((account) => ({
      number: account.number,
      subject: account.subjectName ?? account.note ?? "Cuenta por pagar",
      balanceUsd: money(decimal(account.balanceUsd)),
      dueDate: account.dueDate?.toISOString().slice(0, 10) ?? null,
    })),
    unconvertedCommissions,
    uncostedMovements,
  };
}
