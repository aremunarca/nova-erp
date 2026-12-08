import { apiError, databaseNotConfigured } from "@/lib/api-error";
import { customerImportSchema } from "@/lib/customer-schema";
import { prisma } from "@/lib/prisma";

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
    const result = await prisma.customer.createMany({ data: parsed.data });
    return Response.json({ imported: result.count }, { status: 201 });
  } catch (error) {
    return apiError(error, "POST /api/customers/import failed");
  }
}
