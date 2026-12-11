import { NextResponse } from "next/server";
import { z } from "zod";
import { HttpError, readBody, route } from "@/lib/http";
import { getSuperAdminPrisma } from "@/lib/prisma-tenant";
import { requireSuperAdmin } from "@/lib/superadmin-auth";

const prisma = getSuperAdminPrisma();

const updateSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  taxId: z.string().trim().max(32).nullable().optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  email: z.string().trim().max(191).nullable().optional(),
  address: z.string().trim().max(255).nullable().optional(),
  logoUrl: z.string().trim().max(500).nullable().optional(),
  baseCurrency: z.enum(["USD", "VES"]).optional(),
  active: z.boolean().optional(),
});

export const PATCH = route<{ params: Promise<{ id: string }> }>(async (request, { params }) => {
  await requireSuperAdmin(request);
  const { id } = await params;
  const data = await readBody(request, updateSchema);

  const existing = await prisma.company.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new HttpError(404, "La empresa no existe.");

  const company = await prisma.company.update({
    where: { id },
    data,
    select: { id: true, name: true, logoUrl: true, active: true },
  });

  return NextResponse.json({ company });
});
