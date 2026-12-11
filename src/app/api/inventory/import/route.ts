import { z } from "zod";
import { databaseNotConfigured } from "@/lib/api-error";
import { guardSession } from "@/lib/http";
import { inventoryApiError, InventoryDomainError } from "@/lib/inventory-api-error";
import {
  inventoryProductCreateSchema,
  type InventoryProductCreateInput,
} from "@/lib/inventory-schema";
import { createInventoryProduct } from "@/lib/inventory-service";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";

const importSchema = z.object({
  products: z.array(z.unknown()).min(1).max(500),
});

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

  const parsed = importSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "El archivo debe contener entre 1 y 500 productos." },
      { status: 400 },
    );
  }

  const products: InventoryProductCreateInput[] = [];
  const skus = new Set<string>();
  for (const [index, rawProduct] of parsed.data.products.entries()) {
    const product = inventoryProductCreateSchema.safeParse(rawProduct);
    if (!product.success) {
      return Response.json(
        {
          error: `Fila ${index + 2}: ${product.error.issues[0]?.message ?? "datos no válidos."}`,
        },
        { status: 400 },
      );
    }
    if (product.data.type === "RECIPE") {
      return Response.json(
        { error: `Fila ${index + 2}: importa recetas desde el formulario para definir sus ingredientes.` },
        { status: 400 },
      );
    }
    if (product.data.sku && skus.has(product.data.sku)) {
      return Response.json(
        { error: `El SKU ${product.data.sku} aparece más de una vez en el archivo.` },
        { status: 400 },
      );
    }
    if (product.data.sku) skus.add(product.data.sku);
    products.push(product.data);
  }

  try {
    const { prisma, companyId } = await getRequestTenantPrisma(request);
    await prisma.$transaction(async (transaction) => {
      for (const product of products) {
        await createInventoryProduct(transaction, product, companyId);
      }
    });
    return Response.json({ imported: products.length }, { status: 201 });
  } catch (error) {
    if (error instanceof InventoryDomainError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    return inventoryApiError(error, "POST /api/inventory/import failed");
  }
}
