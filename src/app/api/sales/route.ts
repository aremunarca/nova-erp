import { Prisma } from "@/generated/prisma/client";
import { fetchBcvRate } from "@/lib/bcv-rate";
import { databaseNotConfigured } from "@/lib/api-error";
import { prisma } from "@/lib/prisma";
import { calculatePaymentTotalBs } from "@/lib/sale-payments";
import { calculateSaleTotals } from "@/lib/sale-totals";
import { SalesDomainError, salesApiError } from "@/lib/sales-api-error";
import { saleCreateSchema } from "@/lib/sales-schema";

export async function POST(request: Request) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }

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

  let bcvRate;
  try {
    bcvRate = await fetchBcvRate();
  } catch (error) {
    console.error("POST /api/sales could not load BCV rate", error);
    return Response.json(
      { error: "No se pudo confirmar la tasa oficial del BCV. La venta no fue registrada." },
      { status: 503 },
    );
  }

  try {
    const { items, customerId, paymentCondition, dueDate, payments } = parsed.data;
    const productIds = items.map((item) => item.productId);
    const sale = await prisma.$transaction(
      async (tx) => {
        const [products, customer] = await Promise.all([
          tx.product.findMany({
            where: { id: { in: productIds }, active: true },
          }),
          customerId
            ? tx.customer.findFirst({
                where: { id: customerId, active: true },
                select: { id: true, name: true },
              })
            : Promise.resolve(null),
        ]);

        if (products.length !== productIds.length) {
          throw new SalesDomainError("Uno o más productos ya no están disponibles.");
        }
        if (customerId && !customer) {
          throw new SalesDomainError("El cliente seleccionado no está disponible.");
        }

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
        if (totals.totalUsd === "0.00" || totals.totalBs === "0.00") {
          throw new SalesDomainError("El total de la venta debe ser mayor que cero.", 400);
        }

        const paymentTotalBs = calculatePaymentTotalBs(payments, bcvRate.rate);
        const totalBsDec = new Prisma.Decimal(totals.totalBs);
        const totalUsdDec = new Prisma.Decimal(totals.totalUsd);
        const paidBsDec = new Prisma.Decimal(paymentTotalBs);

        if (paymentCondition === "CASH" && !paidBsDec.equals(totalBsDec)) {
          throw new SalesDomainError(
            "Los pagos deben cubrir exactamente el total de la venta, convertido a bolívares.",
            400,
          );
        }

        if (paymentCondition === "CREDIT" && paidBsDec.gt(totalBsDec)) {
          throw new SalesDomainError(
            "El abono inicial no puede superar el total de la venta.",
            400,
          );
        }

        for (const [index, item] of items.entries()) {
          const product = productById.get(item.productId);
          if (!product || product.type === "SERVICE") {
            continue;
          }

          const result = await tx.product.updateMany({
            where: {
              id: product.id,
              active: true,
              stock: { gte: new Prisma.Decimal(item.quantity.toString()) },
            },
            data: { stock: { decrement: new Prisma.Decimal(totals.lines[index].quantity) } },
          });

          if (result.count !== 1) {
            throw new SalesDomainError(`Existencia insuficiente para ${product.name}.`);
          }
        }

        const createdSale = await tx.sale.create({
          data: {
            customerId: customer?.id ?? null,
            paymentCondition,
            exchangeRate: new Prisma.Decimal(bcvRate.rate),
            exchangeRateDate: new Date(`${bcvRate.date}T00:00:00.000Z`),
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
            customer: { select: { id: true, name: true } },
            items: true,
            payments: true,
          },
        });

        let pendingAccount: { id: string; number: number; status: string; balanceUsd: string; balanceBs: string } | null = null;
        if (paymentCondition === "CREDIT" && customer) {
          const rateDec = new Prisma.Decimal(bcvRate.rate);
          const paidUsdDec = paidBsDec.equals(totalBsDec)
            ? totalUsdDec
            : paidBsDec.div(rateDec).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
          const balanceBsDec = totalBsDec.minus(paidBsDec).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
          const balanceUsdDec = totalUsdDec.minus(paidUsdDec).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
          const status = balanceBsDec.lte(0) ? "PAID" : paidBsDec.gt(0) ? "PARTIAL" : "PENDING";

          const createdAccount = await tx.pendingAccount.create({
            data: {
              saleId: createdSale.id,
              customerId: customer.id,
              status,
              totalUsd: totalUsdDec,
              totalBs: totalBsDec,
              paidUsd: paidUsdDec,
              paidBs: paidBsDec,
              balanceUsd: balanceUsdDec,
              balanceBs: balanceBsDec,
              dueDate: dueDate ? new Date(`${dueDate}T00:00:00.000Z`) : null,
              note: `Venta a crédito #${createdSale.number}`,
              payments: payments.length
                ? {
                    create: payments.map((payment) => {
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

        return { ...createdSale, pendingAccount };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return Response.json(
      {
        sale: {
          id: sale.id,
          number: sale.number,
          channel: sale.channel,
          paymentCondition: sale.paymentCondition,
          customer: sale.customer,
          pendingAccount: sale.pendingAccount,
          exchangeRate: sale.exchangeRate.toString(),
          exchangeRateDate: bcvRate.date,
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
        },
      },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return salesApiError(error, "POST /api/sales failed");
  }
}
