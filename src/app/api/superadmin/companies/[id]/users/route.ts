import { NextResponse } from "next/server";
import { z } from "zod";
import { HttpError, readBody, route } from "@/lib/http";
import { getSuperAdminPrisma } from "@/lib/prisma-tenant";
const prisma = getSuperAdminPrisma();
import { hashPassword } from "@/lib/session";
import { parseSidebarItems } from "@/lib/sidebar-modules";
import { requireSuperAdmin } from "@/lib/superadmin-auth";

const createUserSchema = z.object({
  fullName: z.string().trim().min(2, "Indica el nombre del usuario.").max(100),
  email: z.email("Correo inválido.").toLowerCase().max(191),
  password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres.").max(200).optional(),
  role: z.enum(["OWNER", "ADMIN", "MANAGER", "ACCOUNTANT", "CASHIER", "VIEWER"]).default("VIEWER"),
  companyRoleId: z.string().trim().min(1).max(30).nullable().optional(),
});

export const GET = route<{ params: Promise<{ id: string }> }>(async (request, { params }) => {
  await requireSuperAdmin(request);
  const { id: companyId } = await params;

  const memberships = await prisma.companyUser.findMany({
    where: { companyId },
    include: {
      user: { select: { id: true, fullName: true, email: true, role: true, isActive: true, createdAt: true } },
      companyRole: { select: { id: true, name: true, sidebarItems: true } },
    },
    orderBy: [{ createdAt: "asc" }],
  });

  return NextResponse.json({
    users: memberships.map((m) => ({
      membershipId: m.id,
      userId: m.user.id,
      fullName: m.user.fullName,
      email: m.user.email,
      systemRole: m.role,
      userActive: m.user.isActive,
      membershipActive: m.active,
      companyRoleId: m.companyRoleId,
      companyRoleName: m.companyRole?.name ?? null,
      sidebarItems: m.companyRole ? parseSidebarItems(m.companyRole.sidebarItems) : null,
      createdAt: m.createdAt.toISOString(),
    })),
  });
});

export const POST = route<{ params: Promise<{ id: string }> }>(async (request, { params }) => {
  await requireSuperAdmin(request);
  const { id: companyId } = await params;
  const data = await readBody(request, createUserSchema);

  const company = await prisma.company.findUnique({ where: { id: companyId }, select: { id: true } });
  if (!company) throw new HttpError(404, "La empresa no existe.");

  if (data.companyRoleId) {
    const roleExists = await prisma.companyRole.findFirst({
      where: { id: data.companyRoleId, companyId },
      select: { id: true },
    });
    if (!roleExists) throw new HttpError(400, "El rol seleccionado no pertenece a esta empresa.");
  }

  let user = await prisma.user.findUnique({ where: { email: data.email } });
  if (!user) {
    if (!data.password) {
      throw new HttpError(400, "Indica una contraseña (mínimo 8 caracteres) para el nuevo usuario.");
    }
    user = await prisma.user.create({
      data: {
        fullName: data.fullName,
        email: data.email,
        passwordHash: await hashPassword(data.password),
        role: data.role,
        activeCompanyId: companyId,
      },
    });
  } else if (!user.activeCompanyId) {
    await prisma.user.update({ where: { id: user.id }, data: { activeCompanyId: companyId } });
  }

  const membership = await prisma.companyUser.upsert({
    where: { companyId_userId: { companyId, userId: user.id } },
    create: {
      companyId,
      userId: user.id,
      role: data.role,
      companyRoleId: data.companyRoleId || null,
      isDefault: true,
    },
    update: {
      role: data.role,
      companyRoleId: data.companyRoleId || null,
      active: true,
    },
  });

  return NextResponse.json({ membershipId: membership.id, userId: user.id }, { status: 201 });
});
