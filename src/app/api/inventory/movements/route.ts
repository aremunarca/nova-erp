import { Prisma } from "@/generated/prisma/client";
import { connection } from "next/server";
import { z } from "zod";
import { databaseNotConfigured } from "@/lib/api-error";
import { inventoryApiError, InventoryDomainError } from "@/lib/inventory-api-error";
import { weightedAverageCost } from "@/lib/inventory-math";
import { stockMovementSchema } from "@/lib/inventory-schema";
import { prisma } from "@/lib/prisma";

const querySchema = z.object({ productId: z.string().trim().min(1).max(30) });

export async function GET(request: Request) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }

  await connection();
  const query = querySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams.entries()),
  );
  if (!query.success) {
    return Response.json({ error: "Indica un producto válido." }, { status: 400 });
  }

  try {
    const movements = await prisma.inventoryMovement.findMany({
      where: { productId: query.data.productId },
      include: { sale: { select: { number: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return Response.json({
      movements: movements.map((movement) => ({
        id: movement.id,
        type: movement.type,
        quantity: movement.quantity.toString(),
        unitCostUsd: movement.unitCostUsd?.toString() ?? null,
        fromLocation: movement.fromLocation,
        toLocation: movement.toLocation,
        note: movement.note,
        saleNumber: movement.sale?.number ?? null,
        createdAt: movement.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return inventoryApiError(error, "GET /api/inventory/movements failed");
  }
}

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

  const parsed = stockMovementSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Los datos del movimiento no son válidos." },
      { status: 400 },
    );
  }

  try {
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
          return transaction.inventoryMovement.create({
            data: {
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
