import { Prisma } from "@/generated/prisma/client";
import { fetchBcvRate } from "@/lib/bcv-rate";
import { databaseNotConfigured } from "@/lib/api-error";
import { guardSession } from "@/lib/http";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";
import { calculatePaymentTotalBs } from "@/lib/sale-payments";
import { calculateSaleTotals } from "@/lib/sale-totals";
import { SalesDomainError, salesApiError } from "@/lib/sales-api-error";
import { saleCreateSchema } from "@/lib/sales-schema";

const IVA_RATE = new Prisma.Decimal("0.16");
const IGTF_RATE = new Prisma.Decimal("0.03");

export async function GET(request: Request) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }
  const denied = await guardSession(request);
  if (denied) return denied;

  const sp = new URL(request.url).searchParams;
  const search = (sp.get("search") ?? "").trim();
  const condition = sp.get("condition");
  const from = sp.get("from");
  const to = sp.get("to");
  const page = Math.max(1, Number.parseInt(sp.get("page") ?? "1", 10) || 1);
  const pageSize = 25;

  const createdAt: Prisma.DateTimeFilter = {};
  if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) {
    createdAt.gte = new Date(`${from}T00:00:00.000Z`);
  }
  if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
    createdAt.lt = new Date(new Date(`${to}T00:00:00.000Z`).getTime() + 86_400_000);
  }

  const numSearch = /^\d+$/.test(search) ? Number(search) : null;
  const where: Prisma.SaleWhereInput = {
    ...(condition === "CASH" || condition === "CREDIT" ? { paymentCondition: condition } : {}),
    ...(Object.keys(createdAt).length ? { createdAt } : {}),
    ...(search
      ? {
          OR: [
            { customer: { name: { contains: search } } },
            { customer: { documentId: { contains: search } } },
            { items: { some: { productName: { contains: search } } } },
            ...(numSearch !== null ? [{ number: numSearch }] : []),
          ],
        }
      : {}),
  };

  try {
    const { prisma, companyId } = await getRequestTenantPrisma(request);
    const [sales, total, company] = await Promise.all([
      prisma.sale.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          customer: { select: { id: true, name: true, documentId: true, phone: true, address: true } },
          items: true,
          payments: true,
          pendingAccount: {
            select: { id: true, number: true, status: true, balanceUsd: true, balanceBs: true },
          },
        },
      }),
      prisma.sale.count({ where }),
      prisma.company.findUnique({
        where: { id: companyId },
        select: { name: true, taxId: true, phone: true, email: true, address: true, logoUrl: true },
      }),
    ]);

    return Response.json(
      {
        company,
        total,
        page,
        pageSize,
        sales: sales.map((sale) => ({
          id: sale.id,
          number: sale.number,
          channel: sale.channel,
          paymentCondition: sale.paymentCondition,
          customer: sale.customer,
          pendingAccount: sale.pendingAccount
            ? {
                id: sale.pendingAccount.id,
                number: sale.pendingAccount.number,
                status: sale.pendingAccount.status,
                balanceUsd: sale.pendingAccount.balanceUsd.toFixed(2),
                balanceBs: sale.pendingAccount.balanceBs.toFixed(2),
              }
            : null,
          exchangeRate: sale.exchangeRate.toString(),
          exchangeRateDate: sale.exchangeRateDate.toISOString().slice(0, 10),
          subtotalUsd:
            sale.subtotalUsd.gt(0)
              ? sale.subtotalUsd.toFixed(2)
              : sale.items
                  .reduce((acc, item) => acc.plus(item.subtotalUsd), new Prisma.Decimal(0))
                  .toFixed(2),
          ivaUsd: sale.ivaUsd.toFixed(2),
          igtfUsd: sale.igtfUsd.toFixed(2),
          extraChargeUsd: sale.extraChargeUsd.toFixed(2),
          changeUsd: sale.changeUsd.toFixed(2),
          changeBs: sale.changeBs.toFixed(2),
          notes: sale.notes,
          totalUsd: sale.totalUsd.toFixed(2),
          totalBs: sale.totalBs.toFixed(2),
          createdAt: sale.createdAt.toISOString(),
          items: sale.items.map((item) => ({
            id: item.id,
            productName: item.productName,
            sku: item.sku,
            unit: item.unit,
            quantity: item.quantity.toString(),
            unitPriceUsd: item.unitPriceUsd.toFixed(6),
            subtotalUsd: item.subtotalUsd.toFixed(2),
            subtotalBs: item.subtotalBs.toFixed(2),
          })),
          payments: sale.payments.map((payment) => ({
            method: payment.method,
            currency: payment.currency,
            amount: payment.amount.toFixed(2),
          })),
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return salesApiError(error, "GET /api/sales failed");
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

  const parsed = saleCreateSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Los datos de la venta no son válidos." },
      { status: 400 },
    );
  }

  const {
    items,
    customerId,
    paymentCondition,
    dueDate,
    customExchangeRate,
    applyIva,
    applyIgtf,
    extraChargeUsd,
    notes,
    change,
    payments,
  } = parsed.data;

  let bcvRate: { rate: string; date: string };
  if (customExchangeRate && customExchangeRate > 0) {
    bcvRate = {
      rate: customExchangeRate.toString(),
      date: new Date().toISOString().slice(0, 10),
    };
  } else {
    try {
      const fetched = await fetchBcvRate();
      bcvRate = { rate: fetched.rate, date: fetched.date };
    } catch (error) {
      console.error("POST /api/sales could not load BCV rate", error);
      return Response.json(
        { error: "No se pudo confirmar la tasa oficial del BCV. La venta no fue registrada." },
        { status: 503 },
      );
    }
  }

  try {
    const { prisma, companyId } = await getRequestTenantPrisma(request);
    const productIds = items.map((item) => item.productId);
    const rateDec = new Prisma.Decimal(bcvRate.rate);

    const bankMethodIds = payments
      .map((p) => p.bankPaymentMethodId)
      .filter((id): id is string => Boolean(id));

    const result = await prisma.$transaction(
      async (tx) => {
        const [products, customer, company, configuredMethods] = await Promise.all([
          tx.product.findMany({
            where: { id: { in: productIds }, active: true },
          }),
          customerId
            ? tx.customer.findFirst({
                where: { id: customerId, active: true },
                select: { id: true, name: true, documentId: true, phone: true, address: true },
              })
            : Promise.resolve(null),
          tx.company.findUnique({
            where: { id: companyId },
            select: { name: true, taxId: true, phone: true, email: true, address: true, logoUrl: true },
          }),
          bankMethodIds.length
            ? tx.bankPaymentMethod.findMany({
                where: { id: { in: bankMethodIds }, active: true, bankAccount: { companyId, active: true } },
                select: { id: true, name: true, commissionPct: true, bankAccountId: true },
              })
            : Promise.resolve([]),
        ]);

        if (products.length !== productIds.length) {
          throw new SalesDomainError("Uno o más productos ya no están disponibles.");
        }
        if (customerId && !customer) {
          throw new SalesDomainError("El cliente seleccionado no está disponible.");
        }

        const methodById = new Map(configuredMethods.map((m) => [m.id, m]));
        const productById = new Map(products.map((product) => [product.id, product]));
        const totals = calculateSaleTotals(
          items.map((item) => {
            const product = productById.get(item.productId);
            if (!product || product.priceUsd.lte(0)) {
              throw new SalesDomainError(
                `Configura un precio mayor que cero para ${product?.name ?? "el producto"}.`,
              );
            }

            return { quantity: item.quantity, unitPriceUsd: product.priceUsd.toString() };
          }),
          bcvRate.rate,
        );

        const subtotalUsdDec = new Prisma.Decimal(totals.totalUsd);
        if (subtotalUsdDec.lte(0)) {
          throw new SalesDomainError("El total de la venta debe ser mayor que cero.", 400);
        }

        const extraDec = new Prisma.Decimal((extraChargeUsd ?? 0).toFixed(2));
        const ivaDec = applyIva
          ? subtotalUsdDec.mul(IVA_RATE).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
          : new Prisma.Decimal(0);

        const usdPaymentsSum = payments.reduce(
          (sum, p) => (p.currency === "USD" ? sum.plus(p.amount.toFixed(2)) : sum),
          new Prisma.Decimal(0),
        );
        const igtfDec = applyIgtf
          ? usdPaymentsSum.mul(IGTF_RATE).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
          : new Prisma.Decimal(0);

        const totalUsdDec = subtotalUsdDec
          .plus(ivaDec)
          .plus(igtfDec)
          .plus(extraDec)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
        const totalBsDec =
          applyIva || applyIgtf || extraDec.gt(0)
            ? totalUsdDec.mul(rateDec).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
            : new Prisma.Decimal(totals.totalBs);

        const paymentTotalBs = calculatePaymentTotalBs(payments, bcvRate.rate);
        const paidBsDec = new Prisma.Decimal(paymentTotalBs);

        if (paymentCondition === "CASH" && paidBsDec.lt(totalBsDec.minus("0.02"))) {
          throw new SalesDomainError(
            "Los pagos deben cubrir el total de la venta (puedes pagar de más para calcular vuelto).",
            400,
          );
        }

        if (paymentCondition === "CREDIT" && paidBsDec.gt(totalBsDec.plus("0.02"))) {
          throw new SalesDomainError(
            "El abono inicial no puede superar el total de la venta.",
            400,
          );
        }

        const changeBsDec =
          paymentCondition === "CASH" && paidBsDec.gt(totalBsDec)
            ? paidBsDec.minus(totalBsDec).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
            : new Prisma.Decimal(0);
        const changeUsdDec = changeBsDec.gt(0)
          ? changeBsDec.div(rateDec).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
          : new Prisma.Decimal(0);

        for (const [index, item] of items.entries()) {
          const product = productById.get(item.productId);
          if (!product || product.type === "SERVICE") {
            continue;
          }

          const updatedStock = await tx.product.updateMany({
            where: {
              id: product.id,
              active: true,
              stock: { gte: new Prisma.Decimal(item.quantity.toString()) },
            },
            data: { stock: { decrement: new Prisma.Decimal(totals.lines[index].quantity) } },
          });

          if (updatedStock.count !== 1) {
            throw new SalesDomainError(`Existencia insuficiente para ${product.name}.`);
          }
        }

        const nextSaleNumber =
          ((await tx.sale.aggregate({ where: { companyId }, _max: { number: true } }))._max.number ?? 0) + 1;

        const createdSale = await tx.sale.create({
          data: {
            companyId,
            number: nextSaleNumber,
            customerId: customer?.id ?? null,
            paymentCondition,
            exchangeRate: rateDec,
            exchangeRateDate: new Date(`${bcvRate.date}T00:00:00.000Z`),
            subtotalUsd: subtotalUsdDec,
            ivaUsd: ivaDec,
            igtfUsd: igtfDec,
            extraChargeUsd: extraDec,
            changeUsd: changeUsdDec,
            changeBs: changeBsDec,
            notes: notes || null,
            totalUsd: totalUsdDec,
            totalBs: totalBsDec,
            items: {
              create: items.map((item, index) => {
                const product = productById.get(item.productId);
                const total = totals.lines[index];
                if (!product) {
                  throw new SalesDomainError("Uno o más productos ya no están disponibles.");
                }

                return {
                  productId: product.id,
                  productName: product.name,
                  sku: product.sku,
                  unit: product.unit,
                  quantity: new Prisma.Decimal(total.quantity),
                  unitPriceUsd: new Prisma.Decimal(total.unitPriceUsd),
                  subtotalUsd: new Prisma.Decimal(total.subtotalUsd),
                  subtotalBs: new Prisma.Decimal(total.subtotalBs),
                };
              }),
            },
            payments: {
              create: payments.map((payment) => ({
                method: payment.method,
                currency: payment.currency,
                amount: new Prisma.Decimal(payment.amount.toFixed(2)),
              })),
            },
          },
          include: {
            customer: { select: { id: true, name: true, documentId: true, phone: true, address: true } },
            items: true,
            payments: true,
          },
        });

        // Acreditar automáticamente los cobros en las cuentas bancarias seleccionadas
        for (const payment of payments) {
          const configured = payment.bankPaymentMethodId
            ? methodById.get(payment.bankPaymentMethodId)
            : undefined;
          const targetAccountId = configured?.bankAccountId ?? payment.bankAccountId ?? null;
          if (!targetAccountId) continue;

          const account = await tx.bankAccount.findFirst({
            where: { id: targetAccountId, active: true },
          });
          if (!account) {
            throw new SalesDomainError("La cuenta bancaria asociada al pago no está disponible.", 404);
          }

          const rawAmount = new Prisma.Decimal(payment.amount.toFixed(2));
          let creditAmount = rawAmount;
          if (account.currency !== payment.currency) {
            creditAmount =
              account.currency === "VES"
                ? rawAmount.mul(rateDec).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
                : rawAmount.div(rateDec).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
          }

          const commissionPct = configured?.commissionPct ?? new Prisma.Decimal(0);
          const commission = commissionPct.gt(0)
            ? creditAmount
                .mul(commissionPct)
                .div(100)
                .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
            : new Prisma.Decimal(0);
          const netCredit = creditAmount.minus(commission);
          const methodName = configured?.name ?? payment.paymentMethodName ?? payment.method;

          await tx.bankAccount.update({
            where: { id: account.id },
            data: {
              balance: account.balance.plus(netCredit),
              movements: {
                create: {
                  companyId,
                  type: "IN",
                  amount: creditAmount,
                  commission,
                  exchangeRate: rateDec,
                  performedBy: "Sistema",
                  reference: `Venta #${createdSale.number}`,
                  note: `Cobro de venta #${createdSale.number} (${methodName})${customer ? ` · ${customer.name}` : ""}`,
                },
              },
            },
          });
        }

        // Descontar vuelto si el cliente pagó de más y se seleccionó una cuenta de vuelto
        if (changeBsDec.gt(0) && change?.bankAccountId) {
          const changeAccount = await tx.bankAccount.findFirst({
            where: { id: change.bankAccountId, active: true },
          });
          if (!changeAccount) {
            throw new SalesDomainError("La cuenta seleccionada para el vuelto no está disponible.", 404);
          }
          const debitChange = changeAccount.currency === "VES" ? changeBsDec : changeUsdDec;
          if (changeAccount.balance.lt(debitChange)) {
            throw new SalesDomainError(
              `Saldo insuficiente en ${changeAccount.name} para entregar el vuelto.`,
              400,
            );
          }
          await tx.bankAccount.update({
            where: { id: changeAccount.id },
            data: {
              balance: changeAccount.balance.minus(debitChange),
              movements: {
                create: {
                  companyId,
                  type: "OUT",
                  amount: debitChange,
                  commission: new Prisma.Decimal(0),
                  exchangeRate: rateDec,
                  performedBy: "Sistema",
                  reference: `Vuelto #${createdSale.number}`,
                  note: `Vuelto entregado en venta #${createdSale.number}${change.paymentMethodName ? ` (${change.paymentMethodName})` : ""}`,
                },
              },
            },
          });
        }

        let pendingAccount: { id: string; number: number; status: string; balanceUsd: string; balanceBs: string } | null = null;
        if (paymentCondition === "CREDIT" && customer) {
          const paidUsdDec = paidBsDec.gte(totalBsDec)
            ? totalUsdDec
            : paidBsDec.div(rateDec).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
          const balanceBsDec = Prisma.Decimal.max(
            0,
            totalBsDec.minus(paidBsDec).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
          );
          const balanceUsdDec = Prisma.Decimal.max(
            0,
            totalUsdDec.minus(paidUsdDec).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
          );
          const status = balanceBsDec.lte(0) ? "PAID" : paidBsDec.gt(0) ? "PARTIAL" : "PENDING";

          const nextAccountNumber =
            ((await tx.pendingAccount.aggregate({ where: { companyId }, _max: { number: true } }))._max.number ?? 0) + 1;
          const now = new Date();
          const issueDateUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

          const createdAccount = await tx.pendingAccount.create({
            data: {
              companyId,
              number: nextAccountNumber,
              saleId: createdSale.id,
              customerId: customer.id,
              status,
              totalUsd: totalUsdDec,
              totalBs: totalBsDec,
              paidUsd: paidUsdDec,
              paidBs: paidBsDec,
              balanceUsd: balanceUsdDec,
              balanceBs: balanceBsDec,
              documentNumber: `Venta #${createdSale.number}`,
              issueDate: issueDateUtc,
              dueDate: dueDate ? new Date(`${dueDate}T00:00:00.000Z`) : null,
              note: notes || `Venta a crédito #${createdSale.number}`,
              observations: notes || null,
              payments: payments.length
                ? {
                    create: payments.map((payment) => {
                      const configured = payment.bankPaymentMethodId
                        ? methodById.get(payment.bankPaymentMethodId)
                        : undefined;
                      const amountDec = new Prisma.Decimal(payment.amount.toFixed(2));
                      const amountBsDec =
                        payment.currency === "USD"
                          ? amountDec.mul(rateDec).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
                          : amountDec;
                      const amountUsdDec =
                        payment.currency === "USD"
                          ? amountDec
                          : amountDec.div(rateDec).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

                      return {
                        bankAccountId: configured?.bankAccountId ?? payment.bankAccountId ?? null,
                        paymentMethodName: configured?.name ?? payment.paymentMethodName ?? null,
                        method: payment.method,
                        currency: payment.currency,
                        amount: amountDec,
                        exchangeRate: rateDec,
                        amountUsd: amountUsdDec,
                        amountBs: amountBsDec,
                        note: `Abono inicial en venta #${createdSale.number}`,
                      };
                    }),
                  }
                : undefined,
            },
            select: { id: true, number: true, status: true, balanceUsd: true, balanceBs: true },
          });
          pendingAccount = {
            id: createdAccount.id,
            number: createdAccount.number,
            status: createdAccount.status,
            balanceUsd: createdAccount.balanceUsd.toFixed(2),
            balanceBs: createdAccount.balanceBs.toFixed(2),
          };
        }

        const movements = items.flatMap((item, index) => {
          const product = productById.get(item.productId);
          if (!product || product.type === "SERVICE") {
            return [];
          }

          return [
            {
              companyId,
              productId: product.id,
              saleId: createdSale.id,
              type: "OUT" as const,
              quantity: new Prisma.Decimal(totals.lines[index].quantity),
              unitCostUsd: product.costUsd,
              fromLocation: product.location,
              note: `Venta #${createdSale.number}`,
            },
          ];
        });
        if (movements.length > 0) {
          await tx.inventoryMovement.createMany({ data: movements });
        }

        return {
          createdSale,
          pendingAccount,
          company,
          subtotalUsd: subtotalUsdDec.toFixed(2),
          ivaUsd: ivaDec.toFixed(2),
          igtfUsd: igtfDec.toFixed(2),
          extraChargeUsd: extraDec.toFixed(2),
          changeUsd: changeUsdDec.toFixed(2),
          changeBs: changeBsDec.toFixed(2),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    const { createdSale, pendingAccount, company } = result;
    return Response.json(
      {
        company,
        sale: {
          id: createdSale.id,
          number: createdSale.number,
          channel: createdSale.channel,
          paymentCondition: createdSale.paymentCondition,
          customer: createdSale.customer,
          pendingAccount,
          exchangeRate: createdSale.exchangeRate.toString(),
          exchangeRateDate: bcvRate.date,
          subtotalUsd: result.subtotalUsd,
          ivaUsd: result.ivaUsd,
          igtfUsd: result.igtfUsd,
          extraChargeUsd: result.extraChargeUsd,
          changeUsd: result.changeUsd,
          changeBs: result.changeBs,
          notes: notes || null,
          totalUsd: createdSale.totalUsd.toFixed(2),
          totalBs: createdSale.totalBs.toFixed(2),
          createdAt: createdSale.createdAt.toISOString(),
          items: createdSale.items.map((item) => ({
            id: item.id,
            productName: item.productName,
            sku: item.sku,
            unit: item.unit,
            quantity: item.quantity.toString(),
            unitPriceUsd: item.unitPriceUsd.toFixed(6),
            subtotalUsd: item.subtotalUsd.toFixed(2),
            subtotalBs: item.subtotalBs.toFixed(2),
          })),
          payments: createdSale.payments.map((payment, idx) => ({
            method: payment.method,
            currency: payment.currency,
            amount: payment.amount.toFixed(2),
            label: payments[idx]?.paymentMethodName ?? undefined,
          })),
        },
      },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return salesApiError(error, "POST /api/sales failed");
  }
}
