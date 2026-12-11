import { NextResponse } from "next/server";
import { z } from "zod";
import { readBody, route } from "@/lib/http";
import { getSuperAdminPrisma } from "@/lib/prisma-tenant";
const prisma = getSuperAdminPrisma();
import { ALL_SIDEBAR_IDS } from "@/lib/sidebar-modules";
import { requireSuperAdmin } from "@/lib/superadmin-auth";

const createSchema = z.object({
  name: z.string().trim().min(2, "El nombre de la empresa es obligatorio.").max(160),
  taxId: z.string().trim().max(32).nullable().optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  email: z.string().trim().max(191).nullable().optional(),
  address: z.string().trim().max(255).nullable().optional(),
  logoUrl: z.string().trim().max(500).nullable().optional(),
  baseCurrency: z.enum(["USD", "VES"]).default("USD"),
});

export const POST = route(async (request) => {
  await requireSuperAdmin(request);
  const data = await readBody(request, createSchema);

  const company = await prisma.company.create({
    data: {
      name: data.name,
      taxId: data.taxId || null,
      phone: data.phone || null,
      email: data.email || null,
      address: data.address || null,
      logoUrl: data.logoUrl || null,
      baseCurrency: data.baseCurrency,
      companyRoles: {
        create: {
          name: "Administrador",
          description: "Acceso completo a todos los módulos",
          sidebarItems: JSON.stringify(ALL_SIDEBAR_IDS),
          isDefault: true,
        },
      },
    },
    select: { id: true, name: true },
  });

  return NextResponse.json({ company }, { status: 201 });
});
