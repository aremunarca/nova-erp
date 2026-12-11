import { Prisma } from "@/generated/prisma/client";
import { databaseNotConfigured } from "@/lib/api-error";
import { guardSession } from "@/lib/http";
import { calculateFinancialSummary } from "@/lib/financial-summary";
import { fetchBcvRate } from "@/lib/bcv-rate";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";
import { z } from "zod";

const querySchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(9999),
});

export async function GET(request: Request) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }
  const denied = await guardSession(request);
  if (denied) return denied;

  const parsed = querySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams.entries()),
  );
  if (!parsed.success) {
    return Response.json({ error: "El mes o año seleccionado no es válido." }, { status: 400 });
  }

  const { month, year } = parsed.data;
  const from = new Date(Date.UTC(year, 0, 1));
  const previousMonth = new Date(Date.UTC(year, month - 2, 1));
  const queryFrom = month === 1 ? previousMonth : from;
  const to = new Date(Date.UTC(year + 1, 0, 1));

  let exchangeRate: string | null = null;
  try {
    exchangeRate = (await fetchBcvRate()).rate;
  } catch (error) {
    console.error("GET /api/financial-summary could not load BCV rate", error);
  }

  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const [sales, productCosts, commissions, expenses, bankAccounts, products, pendingAccounts] =
      await Promise.all([
        prisma.sale.findMany({
          where: { createdAt: { gte: queryFrom, lt: to } },
          select: { createdAt: true, totalUsd: true },
        }),
        prisma.inventoryMovement.findMany({
          where: {
            saleId: { not: null },
            type: "OUT",
            createdAt: { gte: queryFrom, lt: to },
          },
          select: { createdAt: true, quantity: true, unitCostUsd: true },
        }),
        prisma.bankMovement.findMany({
          where: {
            type: { in: ["IN", "OUT"] },
            commission: { gt: new Prisma.Decimal(0) },
            createdAt: { gte: queryFrom, lt: to },
          },
          select: {
            createdAt: true,
            commission: true,
            exchangeRate: true,
            bankAccount: { select: { currency: true } },
          },
        }),
        prisma.expense.findMany({
          where: { expenseDate: { gte: queryFrom, lt: to } },
          select: { expenseDate: true, amountUsd: true },
        }),
        prisma.bankAccount.findMany({
          where: { active: true },
          select: { currency: true, balance: true },
        }),
        prisma.product.findMany({
          where: { active: true },
          select: { stock: true, costUsd: true },
        }),
        prisma.pendingAccount.findMany({
          where: { status: { in: ["PENDING", "PARTIAL"] } },
          select: { type: true, balanceUsd: true },
        }),
      ]);

    const summary = calculateFinancialSummary({
      year,
      month,
      exchangeRate,
      sales: sales.map((sale) => ({
        createdAt: sale.createdAt,
        totalUsd: sale.totalUsd.toString(),
      })),
      productCosts: productCosts.map((movement) => ({
        createdAt: movement.createdAt,
        quantity: movement.quantity.toString(),
        unitCostUsd: movement.unitCostUsd?.toString() ?? null,
      })),
      commissions: commissions.map((movement) => ({
        createdAt: movement.createdAt,
        currency: movement.bankAccount.currency,
        commission: movement.commission.toString(),
        exchangeRate: movement.exchangeRate?.toString() ?? null,
      })),
      expenses: expenses.map((expense) => ({
        expenseDate: expense.expenseDate,
        amountUsd: expense.amountUsd.toString(),
      })),
      bankAccounts: bankAccounts.map((account) => ({
        currency: account.currency,
        balance: account.balance.toString(),
      })),
      products: products.map((product) => ({
        stock: product.stock.toString(),
        costUsd: product.costUsd.toString(),
      })),
      pendingAccounts: pendingAccounts.map((account) => ({
        type: account.type,
        balanceUsd: account.balanceUsd.toString(),
      })),
    });

    const warnings: string[] = [];
    if (summary.unconvertedCommissions > 0) {
      warnings.push(
        `${summary.unconvertedCommissions} comisión(es) en bolívares sin tasa de cambio no se incluyeron en la utilidad.`,
      );
    }
    if (summary.unconvertedBankAccounts > 0) {
      warnings.push(
        `${summary.unconvertedBankAccounts} cuenta(s) en bolívares no se incluyeron en el capital porque no hay una tasa BCV disponible.`,
      );
    }
    if (summary.uncostedProductMovements > 0) {
      warnings.push(
        `${summary.uncostedProductMovements} movimiento(s) de venta sin costo registrado no se incluyeron en el cálculo de utilidad.`,
      );
    }

    return Response.json(
      { ...summary, year, month, exchangeRate, warnings },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("GET /api/financial-summary failed", error);
    return Response.json(
      { error: "No se pudo cargar el resumen financiero." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
