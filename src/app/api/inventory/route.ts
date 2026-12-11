import { Prisma } from "@/generated/prisma/client";
import { connection } from "next/server";
import { z } from "zod";
import { fetchBcvRate } from "@/lib/bcv-rate";
import { databaseNotConfigured } from "@/lib/api-error";
import { guardSession } from "@/lib/http";
import { inventoryApiError } from "@/lib/inventory-api-error";
import { applyInventoryPurchasePayment } from "@/lib/inventory-purchase-payment";
import {
  inventoryProductCreateSchema,
} from "@/lib/inventory-schema";
import { createInventoryProduct } from "@/lib/inventory-service";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";

const querySchema = z.object({
  search: z.string().trim().max(100).default(""),
  category: z.string().trim().max(100).default(""),
  location: z.string().trim().max(100).default(""),
  status: z.enum(["active", "inactive", "all"]).default("active"),
  type: z.enum(["GOODS", "RAW_MATERIAL", "RECIPE", "SERVICE", ""]).default(""),
  page: z.coerce.number().int().min(1).default(1),
});

const pageSize = 50;

function serializeProduct(product: {
  id: string;
  sku: string | null;
  name: string;
  category: string | null;
  location: string | null;
  type: string;
  unit: string;
  costUsd: { toString(): string };
  priceUsd: { toString(): string };
  stock: { toString(): string };
  active: boolean;
  recipeComponents?: {
    quantity: { toString(): string };
    component: { id: string; name: string; unit: string };
  }[];
}) {
  return {
    id: product.id,
    sku: product.sku,
    name: product.name,
    category: product.category,
    location: product.location,
    type: product.type,
    unit: product.unit,
    costUsd: product.costUsd.toString(),
    priceUsd: product.priceUsd.toString(),
    stock: product.stock.toString(),
    active: product.active,
    recipeComponents:
      product.recipeComponents?.map((entry) => ({
        productId: entry.component.id,
        name: entry.component.name,
        unit: entry.component.unit,
        quantity: entry.quantity.toString(),
      })) ?? [],
  };
}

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
    return Response.json({ error: "Los filtros enviados no son válidos." }, { status: 400 });
  }

  const { search, category, location, status, type, page } = query.data;
  const where: Prisma.ProductWhereInput = {
    ...(status === "active" ? { active: true } : status === "inactive" ? { active: false } : {}),
    ...(type && { type }),
    ...(category && { category }),
    ...(location && { location }),
    ...(search && {
      OR: [{ name: { contains: search } }, { sku: { contains: search } }],
    }),
  };

  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const [products, total, categories, locations, activeProducts] = await Promise.all([
      prisma.product.findMany({
        where,
        include: {
          recipeComponents: {
            include: { component: { select: { id: true, name: true, unit: true } } },
          },
        },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.product.count({ where }),
      prisma.product.findMany({
        where: { active: true, category: { not: null } },
        select: { category: true },
        distinct: ["category"],
        orderBy: { category: "asc" },
      }),
      prisma.product.findMany({
        where: { active: true, location: { not: null } },
        select: { location: true },
        distinct: ["location"],
        orderBy: { location: "asc" },
      }),
      prisma.product.findMany({
        where: { active: true },
        select: {
          id: true,
          name: true,
          unit: true,
          location: true,
          type: true,
          stock: true,
          costUsd: true,
          priceUsd: true,
        },
      }),
    ]);

    const summary = activeProducts.reduce(
      (totals, product) => ({
        inventoryValue: totals.inventoryValue.plus(product.stock.mul(product.costUsd)),
        saleValue: totals.saleValue.plus(product.stock.mul(product.priceUsd)),
      }),
      { inventoryValue: new Prisma.Decimal(0), saleValue: new Prisma.Decimal(0) },
    );

    return Response.json(
      {
        products: products.map(serializeProduct),
        productOptions: activeProducts.map((product) => ({
          id: product.id,
          name: product.name,
          unit: product.unit,
          location: product.location,
          type: product.type,
          stock: product.stock.toString(),
          costUsd: product.costUsd.toString(),
          active: true,
        })),
        categories: categories.flatMap((entry) => entry.category ?? []),
        locations: locations.flatMap((entry) => entry.location ?? []),
        summary: {
          inventoryValue: summary.inventoryValue.toFixed(2),
          saleValue: summary.saleValue.toFixed(2),
        },
        total,
        page,
        pageSize,
        hasMore: page * pageSize < total,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return inventoryApiError(error, "GET /api/inventory failed");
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

  const parsed = inventoryProductCreateSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Los datos del producto no son válidos." },
      { status: 400 },
    );
  }

  let bcvRate: string | null = null;
  if (parsed.data.purchasePayment && parsed.data.purchasePayment.mode !== "NONE") {
    try {
      bcvRate = (await fetchBcvRate()).rate;
    } catch {
      bcvRate = null;
    }
  }

  try {
    const { prisma, companyId } = await getRequestTenantPrisma(request);
    const product = await prisma.$transaction(async (transaction) => {
      const created = await createInventoryProduct(transaction, parsed.data, companyId);
      if (parsed.data.type !== "SERVICE" && parsed.data.purchasePayment?.mode && parsed.data.purchasePayment.mode !== "NONE") {
        await applyInventoryPurchasePayment(transaction, {
          companyId,
          productName: created.name,
          quantity: new Prisma.Decimal(parsed.data.stock),
          unit: created.unit,
          unitCostUsd: new Prisma.Decimal(parsed.data.costUsd),
          payment: parsed.data.purchasePayment,
          bcvRate,
        });
      }
      return created;
    });
    return Response.json({ product: serializeProduct(product) }, { status: 201 });
  } catch (error) {
    return inventoryApiError(error, "POST /api/inventory failed");
  }
}
