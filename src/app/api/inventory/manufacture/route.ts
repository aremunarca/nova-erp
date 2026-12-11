import { Prisma } from "@/generated/prisma/client";
import { databaseNotConfigured } from "@/lib/api-error";
import { guardSession } from "@/lib/http";
import { inventoryApiError, InventoryDomainError } from "@/lib/inventory-api-error";
import { recipeUnitCost, weightedAverageCost } from "@/lib/inventory-math";
import { manufactureSchema } from "@/lib/inventory-schema";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";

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

  const parsed = manufactureSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Los datos de fabricación no son válidos." },
      { status: 400 },
    );
  }

  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const recipe = await prisma.$transaction(
      async (transaction) => {
        const product = await transaction.product.findFirst({
          where: { id: parsed.data.productId, active: true, type: "RECIPE" },
          include: { recipeComponents: { include: { component: true } } },
        });
        if (!product) {
          throw new InventoryDomainError("Selecciona una receta o combo activo.", 404);
        }
        if (product.recipeComponents.length === 0) {
          throw new InventoryDomainError("La receta no tiene ingredientes configurados.", 400);
        }

        const quantity = new Prisma.Decimal(parsed.data.quantity);
        const producedUnitCost = recipeUnitCost(
          product.recipeComponents.map((entry) => ({
            quantity: entry.quantity,
            unitCostUsd: entry.component.costUsd,
          })),
        );
        for (const entry of product.recipeComponents) {
          const component = entry.component;
          if (!component.active || component.type === "SERVICE") {
            throw new InventoryDomainError(
              `El ingrediente ${component.name} no puede usarse en esta receta.`,
              400,
            );
          }

          const needed = entry.quantity.mul(quantity);
          const updated = await transaction.product.updateMany({
            where: { id: component.id, active: true, stock: { gte: needed } },
            data: { stock: { decrement: needed } },
          });
          if (updated.count !== 1) {
            throw new InventoryDomainError(`Existencia insuficiente de ${component.name}.`, 400);
          }

          await transaction.inventoryMovement.create({
            data: {
              companyId: product.companyId,
              productId: component.id,
              type: "OUT",
              quantity: needed,
              unitCostUsd: component.costUsd,
              fromLocation: component.location,
              note: parsed.data.note ?? `Fabricación de ${product.name}`,
            },
          });
        }

        const nextStock = product.stock.plus(quantity);
        const nextCost = weightedAverageCost(
          product.stock,
          product.costUsd,
          quantity,
          producedUnitCost,
        );
        await transaction.product.update({
          where: { id: product.id },
          data: { stock: nextStock, costUsd: nextCost },
        });
        await transaction.inventoryMovement.create({
          data: {
            companyId: product.companyId,
            productId: product.id,
            type: "PRODUCTION",
            quantity,
            unitCostUsd: producedUnitCost,
            toLocation: product.location,
            note: parsed.data.note ?? `Fabricación de ${product.name}`,
          },
        });

        return { id: product.id, name: product.name, quantity: quantity.toString() };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    return Response.json({ production: recipe }, { status: 201 });
  } catch (error) {
    return inventoryApiError(error, "POST /api/inventory/manufacture failed");
  }
}
