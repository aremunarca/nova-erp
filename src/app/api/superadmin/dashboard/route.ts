import { NextResponse } from "next/server";
import { route } from "@/lib/http";
import { getSuperAdminPrisma } from "@/lib/prisma-tenant";
import { requireSuperAdmin } from "@/lib/superadmin-auth";

const prisma = getSuperAdminPrisma();

export const GET = route(async (request) => {
  await requireSuperAdmin(request);

  const [companies, totalUsers, totalBankAccounts, totalPendingAccounts, totalSales] = await Promise.all([
    prisma.company.findMany({
      include: {
        bankAccounts: {
          select: { id: true, name: true, bankName: true, currency: true, balance: true, active: true },
          orderBy: [{ active: "desc" }, { name: "asc" }],
        },
        _count: {
          select: {
            users: true,
            companyRoles: true,
            sales: true,
            pendingAccounts: { where: { status: { in: ["PENDING", "PARTIAL"] } } },
          },
        },
      },
      orderBy: [{ active: "desc" }, { createdAt: "asc" }],
    }),
    prisma.user.count(),
    prisma.bankAccount.count(),
    prisma.pendingAccount.count({ where: { status: { in: ["PENDING", "PARTIAL"] } } }),
    prisma.sale.count(),
  ]);

  return NextResponse.json(
    {
      metrics: {
        totalCompanies: companies.length,
        activeCompanies: companies.filter((c) => c.active).length,
        totalUsers,
        totalBankAccounts,
        totalPendingAccounts,
        totalSales,
      },
      companies: companies.map((c) => ({
        id: c.id,
        name: c.name,
        taxId: c.taxId,
        phone: c.phone,
        email: c.email,
        address: c.address,
        logoUrl: c.logoUrl,
        baseCurrency: c.baseCurrency,
        active: c.active,
        createdAt: c.createdAt.toISOString(),
        usersCount: c._count.users,
        rolesCount: c._count.companyRoles,
        salesCount: c._count.sales,
        pendingAccountsCount: c._count.pendingAccounts,
        bankAccounts: c.bankAccounts.map((b) => ({
          id: b.id,
          name: b.name,
          bankName: b.bankName,
          currency: b.currency,
          balance: b.balance.toFixed(2),
          active: b.active,
        })),
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
});
