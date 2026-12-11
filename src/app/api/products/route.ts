import { Prisma } from "@/generated/prisma/client";
import { z } from "zod";
import { databaseNotConfigured } from "@/lib/api-error";
import { guardSession } from "@/lib/http";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";
import { salesApiError } from "@/lib/sales-api-error";

const querySchema = z.object({
  search: z.string().trim().max(100).default(""),
  category: z.string().trim().max(100).default(""),
  location: z.string().trim().max(100).default(""),
  page: z.coerce.number().int().min(1).default(1),
});

const pageSize = 48;

function serializeProduct(product: {
  id: string;
  sku: string | null;
  name: string;
  category: string | null;
  location: string | null;
  type: string;
  unit: string;
  priceUsd: { toString(): string };
  stock: { toString(): string };
}) {
  return {
    id: product.id,
    sku: product.sku,
    name: product.name,
    category: product.category,
    location: product.location,
    type: product.type,
    unit: product.unit,
    priceUsd: product.priceUsd.toString(),
    stock: product.stock.toString(),
  };
}

export async function GET(request: Request) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }
  const denied = await guardSession(request);
  if (denied) return denied;

  const query = querySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams.entries()),
  );
  if (!query.success) {
    return Response.json({ error: "Los filtros enviados no son válidos." }, { status: 400 });
  }

  const { search, category, location, page } = query.data;
  const where: Prisma.ProductWhereInput = {
    active: true,
    ...(category === "uncategorized"
      ? { category: null }
      : category === "Materia Prima"
        ? { type: "RAW_MATERIAL" }
        : category
          ? { category }
          : {}),
    ...(location && { location }),
    ...(search && {
      OR: [
        { name: { contains: search } },
        { sku: { contains: search } },
      ],
    }),
  };

  try {
    const { prisma, companyId } = await getRequestTenantPrisma(request);
    const [products, total, categories, locations, recentItems] = await Promise.all([
      prisma.product.findMany({
        where,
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
      prisma.saleItem.findMany({
        where: { productId: { not: null }, product: { is: { active: true, companyId } } },
        orderBy: { sale: { createdAt: "desc" } },
        distinct: ["productId"],
        take: 5,
        select: { productId: true },
      }),
    ]);

    const recentIds = recentItems.flatMap((item) => item.productId ?? []);
    const recentProducts = await prisma.product.findMany({
      where: { id: { in: recentIds }, active: true },
    });
    const recentById = new Map(recentProducts.map((product) => [product.id, product]));

    return Response.json(
      {
        products: products.map(serializeProduct),
        recentProducts: recentIds.flatMap((id) => {
          const product = recentById.get(id);
          return product ? [serializeProduct(product)] : [];
        }),
        categories: categories.flatMap((entry) => entry.category ?? []),
        locations: locations.flatMap((entry) => entry.location ?? []),
        total,
        page,
        pageSize,
        hasMore: page * pageSize < total,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return salesApiError(error, "GET /api/products failed");
  }
}
