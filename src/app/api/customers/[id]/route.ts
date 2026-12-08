import { customerUpdateSchema } from "@/lib/customer-schema";
import { apiError, databaseNotConfigured } from "@/lib/api-error";
import { prisma } from "@/lib/prisma";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PUT(request: Request, context: RouteContext) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }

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
    const customer = await prisma.customer.update({
      where: { id },
      data: parsed.data,
    });
    return Response.json({ customer });
  } catch (error) {
    return apiError(error, "PUT /api/customers/[id] failed");
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }

  const { id } = await context.params;

  try {
    await prisma.customer.delete({ where: { id } });
    return new Response(null, { status: 204 });
  } catch (error) {
    return apiError(error, "DELETE /api/customers/[id] failed");
  }
}
