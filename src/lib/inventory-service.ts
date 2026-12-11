import { Prisma } from "@/generated/prisma/client";
import { InventoryDomainError } from "@/lib/inventory-api-error";
import type { InventoryProductCreateInput } from "@/lib/inventory-schema";
import type { TenantTransactionClient } from "@/lib/prisma-tenant";

export async function createInventoryProduct(
  transaction: Prisma.TransactionClient | TenantTransactionClient,
  input: InventoryProductCreateInput,
  companyId: string,
) {
  const componentIds = input.recipeComponents.map((component) => component.productId);
  if (componentIds.length > 0) {
    const components = await transaction.product.findMany({
      where: { id: { in: componentIds }, active: true },
      select: { id: true },
    });
    if (components.length !== componentIds.length) {
      throw new InventoryDomainError("Uno o más ingredientes no están disponibles.", 400);
    }
  }

  const product = await transaction.product.create({
    data: {
      companyId,
      sku: input.sku,
      name: input.name,
      category: input.category,
      location: input.location,
      type: input.type,
      unit: input.unit,
      costUsd: new Prisma.Decimal(input.costUsd),
      priceUsd: new Prisma.Decimal(input.priceUsd),
      stock: new Prisma.Decimal(input.stock),
    },
  });

  if (componentIds.includes(product.id)) {
    throw new InventoryDomainError("Un producto no puede ser ingrediente de sí mismo.", 400);
  }

  if (input.recipeComponents.length > 0) {
    await transaction.recipeComponent.createMany({
      data: input.recipeComponents.map((component) => ({
        recipeId: product.id,
        componentId: component.productId,
        quantity: new Prisma.Decimal(component.quantity),
      })),
    });
  }
  if (new Prisma.Decimal(input.stock).gt(0)) {
    await transaction.inventoryMovement.create({
      data: {
        companyId,
        productId: product.id,
        type: "IN",
        quantity: new Prisma.Decimal(input.stock),
        unitCostUsd: new Prisma.Decimal(input.costUsd),
        toLocation: input.location,
        note: "Existencia inicial",
      },
    });
  }

  return product;
}
