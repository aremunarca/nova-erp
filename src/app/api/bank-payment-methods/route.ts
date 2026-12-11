import { Prisma } from "@/generated/prisma/client";
import { databaseNotConfigured } from "@/lib/api-error";
import { guardSession } from "@/lib/http";
import { bankPaymentMethodCreateSchema } from "@/lib/bank-accounts-schema";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";

export async function GET(request: Request) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }
  const denied = await guardSession(request);
  if (denied) return denied;

  try {
    const { prisma, companyId } = await getRequestTenantPrisma(request);
    const methods = await prisma.bankPaymentMethod.findMany({
      where: { active: true, bankAccount: { active: true, companyId } },
      include: {
        bankAccount: { select: { id: true, name: true, currency: true, bankName: true } },
      },
      orderBy: [{ createdAt: "asc" }],
    });

    return Response.json(
      {
        methods: methods.map((m) => ({
          id: m.id,
          name: m.name,
          commissionPct: m.commissionPct.toFixed(2),
          bankAccountId: m.bankAccount.id,
          bankAccountName: m.bankAccount.name,
          currency: m.bankAccount.currency,
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("GET /api/bank-payment-methods failed", error);
    return Response.json({ error: "No se pudieron cargar los métodos de pago." }, { status: 500 });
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

  const parsed = bankPaymentMethodCreateSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Los datos del método no son válidos." },
      { status: 400 },
    );
  }

  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const { bankAccountId, name, commissionPct } = parsed.data;
    const account = await prisma.bankAccount.findFirst({ where: { id: bankAccountId, active: true }, select: { id: true } });
    if (!account) {
      return Response.json({ error: "La cuenta bancaria seleccionada no está disponible." }, { status: 404 });
    }

    const created = await prisma.bankPaymentMethod.create({
      data: {
        bankAccountId,
        name,
        commissionPct: new Prisma.Decimal(commissionPct.toFixed(2)),
      },
      select: { id: true, name: true },
    });

    return Response.json({ method: created }, { status: 201 });
  } catch (error) {
    console.error("POST /api/bank-payment-methods failed", error);
    return Response.json({ error: "No se pudo crear el método de pago." }, { status: 500 });
  }
}
