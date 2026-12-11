import { databaseNotConfigured } from "@/lib/api-error";
import { guardSession } from "@/lib/http";
import { bankAccountUpdateSchema } from "@/lib/bank-accounts-schema";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }
  const denied = await guardSession(request);
  if (denied) return denied;

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "El cuerpo de la solicitud debe ser JSON válido." }, { status: 400 });
  }

  const parsed = bankAccountUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Los datos no son válidos." },
      { status: 400 },
    );
  }

  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const existing = await prisma.bankAccount.findUnique({ where: { id }, select: { id: true } });
    if (!existing) {
      return Response.json({ error: "La cuenta bancaria no existe." }, { status: 404 });
    }

    const updated = await prisma.bankAccount.update({
      where: { id },
      data: parsed.data,
      select: { id: true, name: true, active: true },
    });

    return Response.json({ account: updated });
  } catch (error) {
    console.error("PATCH /api/bank-accounts/[id] failed", error);
    return Response.json({ error: "No se pudo actualizar la cuenta bancaria." }, { status: 500 });
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }
  const denied = await guardSession(request);
  if (denied) return denied;

  const { id } = await context.params;
  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const existing = await prisma.bankAccount.findUnique({
      where: { id },
      select: { id: true, _count: { select: { pendingAccountPayments: true } } },
    });
    if (!existing) {
      return Response.json({ error: "La cuenta bancaria no existe." }, { status: 404 });
    }

    if (existing._count.pendingAccountPayments > 0) {
      await prisma.bankAccount.update({ where: { id }, data: { active: false } });
      return Response.json({ ok: true, deactivated: true });
    }

    await prisma.bankAccount.delete({ where: { id } });
    return Response.json({ ok: true, deactivated: false });
  } catch (error) {
    console.error("DELETE /api/bank-accounts/[id] failed", error);
    return Response.json({ error: "No se pudo eliminar la cuenta bancaria." }, { status: 500 });
  }
}
