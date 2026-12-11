import { z } from "zod";
import { apiError, databaseNotConfigured } from "@/lib/api-error";
import { guardSession } from "@/lib/http";
import { customerCreateSchema } from "@/lib/customer-schema";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";

const querySchema = z.object({
  search: z.string().trim().max(100).default(""),
  status: z.enum(["all", "active", "inactive"]).default("all"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});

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

  const { search, status, page, pageSize } = query.data;

  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const where = {
      ...(status !== "all" && { active: status === "active" }),
      ...(search && {
        OR: [
          { name: { contains: search } },
          { documentId: { contains: search } },
          { phone: { contains: search } },
          { email: { contains: search } },
        ],
      }),
    };

    const [rawCustomers, total, active, inactive] = await Promise.all([
      prisma.customer.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { name: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          sales: {
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              totalUsd: true,
              createdAt: true,
              items: {
                select: {
                  productId: true,
                  productName: true,
                  quantity: true,
                  subtotalUsd: true,
                },
              },
            },
          },
        },
      }),
      prisma.customer.count({ where }),
      prisma.customer.count({ where: { active: true } }),
      prisma.customer.count({ where: { active: false } }),
    ]);

    const customers = rawCustomers.map(({ sales, ...customer }) => {
      const ordersCount = sales.length;
      const totalSpent = sales.reduce((sum, sale) => sum + Number(sale.totalUsd), 0);
      const averageTicket = ordersCount > 0 ? totalSpent / ordersCount : 0;
      const lastPurchaseAt = sales[0]?.createdAt.toISOString() ?? null;

      const productTotals = new Map<string, { name: string; qty: number; usd: number }>();
      for (const sale of sales) {
        for (const item of sale.items) {
          const key = item.productId ?? item.productName;
          const prev = productTotals.get(key) ?? { name: item.productName, qty: 0, usd: 0 };
          prev.qty += Number(item.quantity);
          prev.usd += Number(item.subtotalUsd);
          productTotals.set(key, prev);
        }
      }
      const topProduct = [...productTotals.values()].sort(
        (a, b) => b.qty - a.qty || b.usd - a.usd,
      )[0];

      return {
        ...customer,
        ordersCount,
        totalSpentUsd: totalSpent.toFixed(2),
        averageTicketUsd: averageTicket.toFixed(2),
        lastPurchaseAt,
        mostPurchasedProduct: topProduct?.name ?? null,
      };
    });

    return Response.json({
      customers,
      total,
      page,
      pageSize,
      metrics: { active, inactive, total: active + inactive },
    });
  } catch (error) {
    return apiError(error, "GET /api/customers failed");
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

  const parsed = customerCreateSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Los datos del cliente no son válidos." },
      { status: 400 },
    );
  }

  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const customer = await prisma.customer.create({ data: parsed.data as never });
    return Response.json({ customer }, { status: 201 });
  } catch (error) {
    return apiError(error, "POST /api/customers failed");
  }
}
