import { Prisma } from "@/generated/prisma/client";
import { databaseNotConfigured } from "@/lib/api-error";
import { guardSession } from "@/lib/http";
import { inventoryApiError, InventoryDomainError } from "@/lib/inventory-api-error";
import { inventoryProductUpdateSchema } from "@/lib/inventory-schema";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";

type RouteParams = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: RouteParams) {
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

  const parsed = inventoryProductUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Los datos del producto no son válidos." },
      { status: 400 },
    );
  }

  const { id } = await params;
  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const product = await prisma.$transaction(async (transaction) => {
      const current = await transaction.product.findUnique({
        where: { id },
        select: { id: true, location: true },
      });
      if (!current) {
        throw new InventoryDomainError("No se encontró el producto solicitado.", 404);
      }
      if (current.location !== parsed.data.location) {
        throw new InventoryDomainError(
          "Usa Traslado de inventario para cambiar la ubicación y dejar registro.",
          400,
        );
      }

      const componentIds = parsed.data.recipeComponents.map((component) => component.productId);
      if (componentIds.includes(id)) {
        throw new InventoryDomainError("Un producto no puede ser ingrediente de sí mismo.", 400);
      }
      if (componentIds.length > 0) {
        const components = await transaction.product.findMany({
          where: { id: { in: componentIds }, active: true },
          select: { id: true },
        });
        if (components.length !== componentIds.length) {
          throw new InventoryDomainError("Uno o más ingredientes no están disponibles.", 400);
        }
      }

      const updated = await transaction.product.update({
        where: { id },
        data: {
          sku: parsed.data.sku,
          name: parsed.data.name,
          category: parsed.data.category,
          type: parsed.data.type,
          unit: parsed.data.unit,
          costUsd: new Prisma.Decimal(parsed.data.costUsd),
          priceUsd: new Prisma.Decimal(parsed.data.priceUsd),
        },
      });

      await transaction.recipeComponent.deleteMany({ where: { recipeId: id } });
      if (parsed.data.recipeComponents.length > 0) {
        await transaction.recipeComponent.createMany({
          data: parsed.data.recipeComponents.map((component) => ({
            recipeId: id,
            componentId: component.productId,
            quantity: new Prisma.Decimal(component.quantity),
          })),
        });
      }

      return updated;
    });
    return Response.json({ product });
  } catch (error) {
    return inventoryApiError(error, "PATCH /api/inventory/[id] failed");
  }
}

export async function DELETE(request: Request, { params }: RouteParams) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }
  const denied = await guardSession(request);
  if (denied) return denied;

  const { id } = await params;
  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const product = await prisma.product.findUnique({
      where: { id },
      select: { id: true, name: true, type: true, stock: true },
    });
    if (!product) {
      throw new InventoryDomainError("No se encontró el producto solicitado.", 404);
    }
    if (product.type !== "SERVICE" && product.stock.gt(0)) {
      throw new InventoryDomainError(
        `Registra la salida de las existencias de ${product.name} antes de desactivarlo.`,
        400,
      );
    }
    await prisma.product.update({ where: { id }, data: { active: false } });
    return new Response(null, { status: 204 });
  } catch (error) {
    return inventoryApiError(error, "DELETE /api/inventory/[id] failed");
  }
}
