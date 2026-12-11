import { Prisma } from "@/generated/prisma/client";
import { connection } from "next/server";
import { z } from "zod";
import { databaseNotConfigured } from "@/lib/api-error";
import { guardSession } from "@/lib/http";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";
import { calculateStatistics } from "@/lib/statistics-summary";

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  });

const querySchema = z.object({
  from: dateSchema,
  to: dateSchema,
});

export async function GET(request: Request) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }
  const denied = await guardSession(request);
  if (denied) return denied;

  await connection();
  const query = querySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams.entries()),
  );
  if (!query.success || query.data.from > query.data.to) {
    return Response.json({ error: "Indica un rango de fechas válido." }, { status: 400 });
  }

  const from = new Date(`${query.data.from}T00:00:00.000Z`);
  const to = new Date(`${query.data.to}T00:00:00.000Z`);
  const toExclusive = new Date(to.getTime() + 86_400_000);
  const periodDays = Math.ceil((toExclusive.getTime() - from.getTime()) / 86_400_000);
  const comparisonFrom = new Date(from.getTime() - periodDays * 86_400_000);

  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const range = { gte: comparisonFrom, lt: toExclusive };
    const [sales, productCosts, commissions, products, payables] = await Promise.all([
      prisma.sale.findMany({
        where: { createdAt: range },
        select: {
          id: true,
          number: true,
          createdAt: true,
          exchangeRate: true,
          totalUsd: true,
          items: {
            select: {
              productId: true,
              productName: true,
              sku: true,
              quantity: true,
              subtotalUsd: true,
              product: { select: { category: true, type: true } },
            },
          },
          payments: { select: { method: true, currency: true, amount: true } },
        },
        orderBy: { createdAt: "asc" },
      }),
      prisma.inventoryMovement.findMany({
        where: {
          saleId: { not: null },
          type: "OUT",
          createdAt: range,
        },
        select: {
          saleId: true,
          productId: true,
          createdAt: true,
          quantity: true,
          unitCostUsd: true,
        },
      }),
      prisma.bankMovement.findMany({
        where: {
          type: { in: ["IN", "OUT"] },
          commission: { gt: new Prisma.Decimal(0) },
          createdAt: range,
        },
        select: {
          createdAt: true,
          commission: true,
          exchangeRate: true,
          bankAccount: { select: { currency: true } },
        },
      }),
      prisma.product.findMany({
        where: { active: true },
        select: {
          id: true,
          name: true,
          sku: true,
          category: true,
          type: true,
          stock: true,
          costUsd: true,
        },
        orderBy: { name: "asc" },
      }),
      prisma.pendingAccount.findMany({
        where: { type: "PAYABLE", status: { in: ["PENDING", "PARTIAL"] } },
        select: {
          number: true,
          subjectName: true,
          note: true,
          balanceUsd: true,
          dueDate: true,
        },
        orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
        take: 10,
      }),
    ]);

    const summary = calculateStatistics({
      from,
      toExclusive,
      comparisonFrom,
      sales: sales.map((sale) => ({
        id: sale.id,
        number: sale.number,
        createdAt: sale.createdAt,
        exchangeRate: sale.exchangeRate,
        totalUsd: sale.totalUsd,
        items: sale.items.map((item) => ({
          productId: item.productId,
          productName: item.productName,
          sku: item.sku,
          quantity: item.quantity,
          subtotalUsd: item.subtotalUsd,
          category: item.product?.category ?? null,
          productType: item.product?.type ?? null,
        })),
        payments: sale.payments.map((payment) => ({
          method: payment.method,
          currency: payment.currency,
          amount: payment.amount,
        })),
      })),
      productCosts,
      commissions: commissions.map((movement) => ({
        createdAt: movement.createdAt,
        currency: movement.bankAccount.currency,
        commission: movement.commission,
        exchangeRate: movement.exchangeRate,
      })),
      products,
      payables,
    });

    const warnings: string[] = [];
    if (summary.unconvertedCommissions > 0) {
      warnings.push(
        `${summary.unconvertedCommissions} comisión(es) en bolívares sin tasa de cambio no se incluyeron en el total.`,
      );
    }
    if (summary.uncostedMovements > 0) {
      warnings.push(
        `${summary.uncostedMovements} movimiento(s) de venta sin costo registrado no se incluyeron en la utilidad.`,
      );
    }

    return Response.json(
      {
        ...summary,
        from: query.data.from,
        to: query.data.to,
        comparisonFrom: comparisonFrom.toISOString().slice(0, 10),
        comparisonTo: new Date(from.getTime() - 86_400_000).toISOString().slice(0, 10),
        warnings,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("GET /api/statistics failed", error);
    return Response.json(
      { error: "No se pudieron cargar las estadísticas." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
