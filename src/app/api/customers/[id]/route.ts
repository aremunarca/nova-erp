import { customerUpdateSchema } from "@/lib/customer-schema";
import { apiError, databaseNotConfigured } from "@/lib/api-error";
import { guardSession } from "@/lib/http";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }
  const denied = await guardSession(request);
  if (denied) return denied;

  const { id } = await context.params;

  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const customer = await prisma.customer.findFirst({
      where: { id },
      include: {
        sales: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            number: true,
            totalUsd: true,
            createdAt: true,
            items: {
              select: {
                id: true,
                productId: true,
                productName: true,
                unit: true,
                quantity: true,
                subtotalUsd: true,
              },
            },
          },
        },
      },
    });

    if (!customer) {
      return Response.json({ error: "Cliente no encontrado." }, { status: 404 });
    }

    const { sales, ...profile } = customer;
    const ordersCount = sales.length;
    const totalSpent = sales.reduce((sum, sale) => sum + Number(sale.totalUsd), 0);
    const averageTicket = ordersCount > 0 ? totalSpent / ordersCount : 0;
    const lastPurchaseAt = sales[0]?.createdAt.toISOString() ?? null;

    const orders = sales.flatMap((sale) =>
      sale.items.map((item) => ({
        id: item.id,
        saleId: sale.id,
        saleNumber: sale.number,
        productName: item.productName,
        unit: item.unit,
        quantity: Number(item.quantity),
        subtotalUsd: Number(item.subtotalUsd).toFixed(2),
        createdAt: sale.createdAt.toISOString(),
      })),
    );

    const productMap = new Map<
      string,
      { productName: string; unit: string; totalQuantity: number; totalUsd: number }
    >();
    for (const sale of sales) {
      for (const item of sale.items) {
        const key = item.productId ?? item.productName;
        const prev = productMap.get(key) ?? {
          productName: item.productName,
          unit: item.unit,
          totalQuantity: 0,
          totalUsd: 0,
        };
        prev.totalQuantity += Number(item.quantity);
        prev.totalUsd += Number(item.subtotalUsd);
        productMap.set(key, prev);
      }
    }

    const topProducts = [...productMap.values()]
      .sort((a, b) => b.totalQuantity - a.totalQuantity || b.totalUsd - a.totalUsd)
      .map((entry) => ({
        productName: entry.productName,
        unit: entry.unit,
        totalQuantity: entry.totalQuantity,
        totalUsd: entry.totalUsd.toFixed(2),
      }));

    return Response.json({
      customer: profile,
      orders,
      topProducts,
      stats: {
        ordersCount,
        totalSpentUsd: totalSpent.toFixed(2),
        averageTicketUsd: averageTicket.toFixed(2),
        lastPurchaseAt,
      },
    });
  } catch (error) {
    return apiError(error, "GET /api/customers/[id] failed");
  }
}

export async function PUT(request: Request, context: RouteContext) {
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

  const parsed = customerUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Los datos del cliente no son válidos." },
      { status: 400 },
    );
  }

  const { id } = await context.params;

  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const customer = await prisma.customer.update({
      where: { id },
      data: parsed.data,
    });
    return Response.json({ customer });
  } catch (error) {
    return apiError(error, "PUT /api/customers/[id] failed");
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }
  const denied = await guardSession(request);
  if (denied) return denied;

  const { id } = await context.params;

  try {
    const { prisma } = await getRequestTenantPrisma(request);
    await prisma.customer.delete({ where: { id } });
    return new Response(null, { status: 204 });
  } catch (error) {
    return apiError(error, "DELETE /api/customers/[id] failed");
  }
}
