import { z } from "zod";
import { apiError, databaseNotConfigured } from "@/lib/api-error";
import { customerCreateSchema } from "@/lib/customer-schema";
import { prisma } from "@/lib/prisma";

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

  const query = querySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams.entries()),
  );
  if (!query.success) {
    return Response.json({ error: "Los filtros enviados no son válidos." }, { status: 400 });
  }

  const { search, status, page, pageSize } = query.data;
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

  try {
    const [customers, total, active, inactive] = await Promise.all([
      prisma.customer.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { name: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.customer.count({ where }),
      prisma.customer.count({ where: { active: true } }),
      prisma.customer.count({ where: { active: false } }),
    ]);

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
    const customer = await prisma.customer.create({ data: parsed.data });
    return Response.json({ customer }, { status: 201 });
  } catch (error) {
    return apiError(error, "POST /api/customers failed");
  }
}
