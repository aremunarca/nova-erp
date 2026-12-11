import { apiError, databaseNotConfigured } from "@/lib/api-error";
import { guardSession } from "@/lib/http";
import { customerImportSchema } from "@/lib/customer-schema";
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

  const rows =
    typeof body === "object" && body !== null && "customers" in body
      ? body.customers
      : undefined;
  const parsed = customerImportSchema.safeParse(rows);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "El archivo contiene datos no válidos." },
      { status: 400 },
    );
  }

  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const result = await prisma.customer.createMany({
      data: parsed.data as never,
    });
    return Response.json({ imported: result.count }, { status: 201 });
  } catch (error) {
    return apiError(error, "POST /api/customers/import failed");
  }
}
