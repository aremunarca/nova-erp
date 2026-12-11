import { Prisma } from "@/generated/prisma/client";
import { connection } from "next/server";
import { z } from "zod";
import { fetchBcvRate } from "@/lib/bcv-rate";
import { databaseNotConfigured } from "@/lib/api-error";
import { guardSession } from "@/lib/http";
import { inventoryApiError, InventoryDomainError } from "@/lib/inventory-api-error";
import { weightedAverageCost } from "@/lib/inventory-math";
import { applyInventoryPurchasePayment } from "@/lib/inventory-purchase-payment";
import { stockMovementSchema } from "@/lib/inventory-schema";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";

const querySchema = z.object({
  productId: z.string().trim().min(1).max(30).optional(),
  kind: z.enum(["all", "in", "out", "transfer", "records"]).default("all"),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  search: z.string().trim().max(100).default(""),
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
  if (!query.success) {
    return Response.json({ error: "Los filtros de movimientos no son válidos." }, { status: 400 });
  }

  const { productId, kind, from, to, search } = query.data;
  const createdAt: Prisma.DateTimeFilter = {};
  if (from) createdAt.gte = new Date(`${from}T00:00:00.000Z`);
  if (to) createdAt.lt = new Date(new Date(`${to}T00:00:00.000Z`).getTime() + 86_400_000);

  const typeFilter: Prisma.InventoryMovementWhereInput =
    kind === "in"
      ? { type: { in: ["IN", "PRODUCTION"] } }
      : kind === "out"
        ? { type: "OUT" }
        : kind === "transfer"
          ? { type: "TRANSFER" }
          : kind === "records"
            ? { type: { in: ["IN", "OUT", "PRODUCTION"] } }
            : {};

  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const movements = await prisma.inventoryMovement.findMany({
      where: {
        ...(productId ? { productId } : {}),
        ...typeFilter,
        ...(Object.keys(createdAt).length ? { createdAt } : {}),
        ...(search
          ? {
              OR: [
                { product: { name: { contains: search } } },
                { note: { contains: search } },
                { fromLocation: { contains: search } },
                { toLocation: { contains: search } },
              ],
            }
          : {}),
      },
      include: {
        product: { select: { id: true, name: true, unit: true, location: true, costUsd: true } },
        sale: { select: { number: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 150,
    });
    return Response.json({
      movements: movements.map((movement) => {
        const unitCost = movement.unitCostUsd ?? movement.product.costUsd;
        return {
          id: movement.id,
          productId: movement.product.id,
          productName: movement.product.name,
          productUnit: movement.product.unit,
          productLocation: movement.product.location,
          type: movement.type,
          quantity: movement.quantity.toString(),
          unitCostUsd: movement.unitCostUsd?.toString() ?? null,
          totalValueUsd: movement.quantity.mul(unitCost).toFixed(2),
          fromLocation: movement.fromLocation,
          toLocation: movement.toLocation,
          note: movement.note,
          saleNumber: movement.sale?.number ?? null,
          createdAt: movement.createdAt.toISOString(),
        };
      }),
    });
  } catch (error) {
    return inventoryApiError(error, "GET /api/inventory/movements failed");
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

  const parsed = stockMovementSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Los datos del movimiento no son válidos." },
      { status: 400 },
    );
  }

  let bcvRate: string | null = null;
  if (
    parsed.data.type === "IN" &&
    parsed.data.purchasePayment &&
    parsed.data.purchasePayment.mode !== "NONE"
  ) {
    try {
      bcvRate = (await fetchBcvRate()).rate;
    } catch {
      bcvRate = null;
    }
  }

  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const result = await prisma.$transaction(
      async (transaction) => {
        const product = await transaction.product.findFirst({
          where: { id: parsed.data.productId, active: true },
        });
        if (!product) {
          throw new InventoryDomainError("El producto no está disponible.", 404);
        }
        if (product.type === "SERVICE") {
          throw new InventoryDomainError("Los servicios no manejan existencias.", 400);
        }

        if (parsed.data.type === "TRANSFER") {
          if (parsed.data.toLocation === product.location) {
            throw new InventoryDomainError("El producto ya está en esa ubicación.", 400);
          }
          await transaction.product.update({
            where: { id: product.id },
            data: { location: parsed.data.toLocation },
          });
          const movement = await transaction.inventoryMovement.create({
            data: {
              companyId: product.companyId,
              productId: product.id,
              type: "TRANSFER",
              quantity: product.stock,
              fromLocation: product.location,
              toLocation: parsed.data.toLocation,
              note: parsed.data.note,
            },
          });
          return movement;
        }

        const quantity = new Prisma.Decimal(parsed.data.quantity);
        if (parsed.data.type === "IN") {
          const unitCost = parsed.data.unitCostUsd
            ? new Prisma.Decimal(parsed.data.unitCostUsd)
            : product.costUsd;
          const newStock = product.stock.plus(quantity);
          const newCost = parsed.data.unitCostUsd
            ? weightedAverageCost(product.stock, product.costUsd, quantity, unitCost)
            : product.costUsd;
          await transaction.product.update({
            where: { id: product.id },
            data: { stock: newStock, costUsd: newCost },
          });
          if (parsed.data.purchasePayment && parsed.data.purchasePayment.mode !== "NONE") {
            await applyInventoryPurchasePayment(transaction, {
              companyId: product.companyId,
              productName: product.name,
              quantity,
              unit: product.unit,
              unitCostUsd: unitCost,
              payment: parsed.data.purchasePayment,
              bcvRate,
            });
          }
          return transaction.inventoryMovement.create({
            data: {
              companyId: product.companyId,
              productId: product.id,
              type: "IN",
              quantity,
              unitCostUsd: unitCost,
              toLocation: product.location,
              note: parsed.data.note,
            },
          });
        }

        const updated = await transaction.product.updateMany({
          where: { id: product.id, active: true, stock: { gte: quantity } },
          data: { stock: { decrement: quantity } },
        });
        if (updated.count !== 1) {
          throw new InventoryDomainError(`Existencia insuficiente para ${product.name}.`, 400);
        }
        return transaction.inventoryMovement.create({
          data: {
            companyId: product.companyId,
            productId: product.id,
            type: "OUT",
            quantity,
            unitCostUsd: product.costUsd,
            fromLocation: product.location,
            note: parsed.data.note,
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    return Response.json({ movement: { id: result.id, type: result.type } }, { status: 201 });
  } catch (error) {
    return inventoryApiError(error, "POST /api/inventory/movements failed");
  }
}
