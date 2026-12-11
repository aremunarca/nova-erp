import { NextResponse } from "next/server";
import { z } from "zod";
import { HttpError, readBody, route } from "@/lib/http";
import { getSuperAdminPrisma } from "@/lib/prisma-tenant";
const prisma = getSuperAdminPrisma();
import { hashPassword } from "@/lib/session";
import { requireSuperAdmin } from "@/lib/superadmin-auth";

const updateUserSchema = z.object({
  companyRoleId: z.string().trim().max(30).nullable().optional(),
  role: z.enum(["OWNER", "ADMIN", "MANAGER", "ACCOUNTANT", "CASHIER", "VIEWER"]).optional(),
  active: z.boolean().optional(),
  password: z.string().min(8).max(200).optional(),
});

export const PATCH = route<{ params: Promise<{ id: string; userId: string }> }>(
  async (request, { params }) => {
    await requireSuperAdmin(request);
    const { id: companyId, userId } = await params;
    const data = await readBody(request, updateUserSchema);

    const membership = await prisma.companyUser.findUnique({
      where: { companyId_userId: { companyId, userId } },
    });
    if (!membership) throw new HttpError(404, "El usuario no pertenece a esta empresa.");

    if (data.companyRoleId) {
      const roleExists = await prisma.companyRole.findFirst({
        where: { id: data.companyRoleId, companyId },
        select: { id: true },
      });
      if (!roleExists) throw new HttpError(400, "El rol elegido no pertenece a esta empresa.");
    }

    await prisma.$transaction(async (tx) => {
      await tx.companyUser.update({
        where: { id: membership.id },
        data: {
          ...(data.companyRoleId !== undefined && { companyRoleId: data.companyRoleId || null }),
          ...(data.role !== undefined && { role: data.role }),
          ...(data.active !== undefined && { active: data.active }),
        },
      });

      if (data.password) {
        await tx.user.update({
          where: { id: userId },
          data: {
            passwordHash: await hashPassword(data.password),
            tokenVersion: { increment: 1 },
          },
        });
      }
    });

    return NextResponse.json({ ok: true });
  },
);
