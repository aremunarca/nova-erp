import { NextResponse } from "next/server";
import { z } from "zod";
import { HttpError, readBody, route } from "@/lib/http";
import { getSuperAdminPrisma } from "@/lib/prisma-tenant";
const prisma = getSuperAdminPrisma();
import { ALL_SIDEBAR_IDS, parseSidebarItems } from "@/lib/sidebar-modules";
import { requireSuperAdmin } from "@/lib/superadmin-auth";

const updateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(255).nullable().optional(),
  sidebarItems: z
    .array(z.enum(ALL_SIDEBAR_IDS as [string, ...string[]]))
    .min(1, "Selecciona al menos un módulo del sidebar.")
    .optional(),
  isDefault: z.boolean().optional(),
  active: z.boolean().optional(),
});

export const PATCH = route<{ params: Promise<{ id: string; roleId: string }> }>(
  async (request, { params }) => {
    await requireSuperAdmin(request);
    const { id: companyId, roleId } = await params;
    const data = await readBody(request, updateSchema);

    const existing = await prisma.companyRole.findFirst({
      where: { id: roleId, companyId },
      select: { id: true },
    });
    if (!existing) throw new HttpError(404, "El rol no existe en esta empresa.");

    const updated = await prisma.companyRole.update({
      where: { id: roleId },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.sidebarItems !== undefined && { sidebarItems: JSON.stringify([...new Set(data.sidebarItems)]) }),
        ...(data.isDefault !== undefined && { isDefault: data.isDefault }),
        ...(data.active !== undefined && { active: data.active }),
      },
    });

    return NextResponse.json({
      role: {
        id: updated.id,
        name: updated.name,
        description: updated.description,
        sidebarItems: parseSidebarItems(updated.sidebarItems),
        isDefault: updated.isDefault,
        active: updated.active,
      },
    });
  },
);

export const DELETE = route<{ params: Promise<{ id: string; roleId: string }> }>(
  async (request, { params }) => {
    await requireSuperAdmin(request);
    const { id: companyId, roleId } = await params;

    const existing = await prisma.companyRole.findFirst({
      where: { id: roleId, companyId },
      select: { id: true },
    });
    if (!existing) throw new HttpError(404, "El rol no existe en esta empresa.");

    await prisma.companyRole.delete({ where: { id: roleId } });
    return NextResponse.json({ ok: true });
  },
);
