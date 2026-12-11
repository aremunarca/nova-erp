import { NextResponse } from "next/server";
import { z } from "zod";
import { HttpError, readBody, route } from "@/lib/http";
import { getSuperAdminPrisma } from "@/lib/prisma-tenant";
const prisma = getSuperAdminPrisma();
import { ALL_SIDEBAR_IDS, parseSidebarItems } from "@/lib/sidebar-modules";
import { requireSuperAdmin } from "@/lib/superadmin-auth";

const roleSchema = z.object({
  name: z.string().trim().min(2, "El nombre del rol es obligatorio.").max(80),
  description: z.string().trim().max(255).nullable().optional(),
  sidebarItems: z
    .array(z.enum(ALL_SIDEBAR_IDS as [string, ...string[]]))
    .min(1, "Selecciona al menos un módulo del sidebar."),
  isDefault: z.boolean().optional(),
});

export const GET = route<{ params: Promise<{ id: string }> }>(async (request, { params }) => {
  await requireSuperAdmin(request);
  const { id: companyId } = await params;

  const roles = await prisma.companyRole.findMany({
    where: { companyId },
    include: { _count: { select: { users: true } } },
    orderBy: [{ isDefault: "desc" }, { name: "asc" }],
  });

  return NextResponse.json({
    roles: roles.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      sidebarItems: parseSidebarItems(r.sidebarItems),
      isDefault: r.isDefault,
      active: r.active,
      usersCount: r._count.users,
    })),
  });
});

export const POST = route<{ params: Promise<{ id: string }> }>(async (request, { params }) => {
  await requireSuperAdmin(request);
  const { id: companyId } = await params;
  const data = await readBody(request, roleSchema);

  const company = await prisma.company.findUnique({ where: { id: companyId }, select: { id: true } });
  if (!company) throw new HttpError(404, "La empresa no existe.");

  const role = await prisma.companyRole.create({
    data: {
      companyId,
      name: data.name,
      description: data.description || null,
      sidebarItems: JSON.stringify([...new Set(data.sidebarItems)]),
      isDefault: data.isDefault ?? false,
    },
  });

  return NextResponse.json(
    {
      role: {
        id: role.id,
        name: role.name,
        description: role.description,
        sidebarItems: parseSidebarItems(role.sidebarItems),
        isDefault: role.isDefault,
        active: role.active,
        usersCount: 0,
      },
    },
    { status: 201 },
  );
});
