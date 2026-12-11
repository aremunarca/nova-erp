import { Prisma } from "@/generated/prisma/client";

type Currency = "USD" | "VES";
type PendingType = "RECEIVABLE" | "PAYABLE";

export type FinancialSummaryInput = {
  year: number;
  month: number;
  exchangeRate: string | null;
  sales: { createdAt: Date; totalUsd: string }[];
  productCosts: { createdAt: Date; quantity: string; unitCostUsd: string | null }[];
  commissions: {
    createdAt: Date;
    currency: Currency;
    commission: string;
    exchangeRate: string | null;
  }[];
  expenses?: { expenseDate: Date; amountUsd: string }[];
  bankAccounts: { currency: Currency; balance: string }[];
  products: { stock: string; costUsd: string }[];
  pendingAccounts: { type: PendingType; balanceUsd: string }[];
};

const MONTH_LABELS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const ZERO = new Prisma.Decimal(0);

function rounded(value: Prisma.Decimal) {
  return value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2);
}

function sum(values: Prisma.Decimal[]) {
  return values.reduce((total, value) => total.plus(value), ZERO);
}

export function calculateFinancialSummary(input: FinancialSummaryInput) {
  const revenueByMonth = MONTH_LABELS.map(() => ZERO);
  const productCostsByMonth = MONTH_LABELS.map(() => ZERO);
  const financialExpensesByMonth = MONTH_LABELS.map(() => ZERO);
  let unconvertedCommissions = 0;
  let uncostedProductMovements = 0;

  for (const sale of input.sales) {
    if (sale.createdAt.getUTCFullYear() !== input.year) continue;
    const monthIndex = sale.createdAt.getUTCMonth();
    revenueByMonth[monthIndex] = revenueByMonth[monthIndex].plus(sale.totalUsd);
  }

  for (const movement of input.productCosts) {
    if (movement.createdAt.getUTCFullYear() !== input.year) continue;
    if (movement.unitCostUsd === null) {
      uncostedProductMovements += 1;
      continue;
    }
    const monthIndex = movement.createdAt.getUTCMonth();
    productCostsByMonth[monthIndex] = productCostsByMonth[monthIndex].plus(
      new Prisma.Decimal(movement.quantity).mul(movement.unitCostUsd),
    );
  }

  for (const movement of input.commissions) {
    if (movement.createdAt.getUTCFullYear() !== input.year) continue;

    let amountUsd = new Prisma.Decimal(movement.commission);
    if (movement.currency === "VES") {
      if (!movement.exchangeRate || new Prisma.Decimal(movement.exchangeRate).lte(0)) {
        unconvertedCommissions += 1;
        continue;
      }
      amountUsd = amountUsd.div(movement.exchangeRate);
    }

    const monthIndex = movement.createdAt.getUTCMonth();
    financialExpensesByMonth[monthIndex] = financialExpensesByMonth[monthIndex].plus(amountUsd);
  }

  for (const expense of input.expenses ?? []) {
    if (expense.expenseDate.getUTCFullYear() !== input.year) continue;
    const monthIndex = expense.expenseDate.getUTCMonth();
    financialExpensesByMonth[monthIndex] = financialExpensesByMonth[monthIndex].plus(
      expense.amountUsd,
    );
  }

  const bankBalance = input.bankAccounts.reduce((total, account) => {
    const balance = new Prisma.Decimal(account.balance);
    if (account.currency === "USD") return total.plus(balance);
    if (!input.exchangeRate || new Prisma.Decimal(input.exchangeRate).lte(0)) return total;
    return total.plus(balance.div(input.exchangeRate));
  }, ZERO);
  const unconvertedBankAccounts =
    input.exchangeRate && new Prisma.Decimal(input.exchangeRate).gt(0)
      ? 0
      : input.bankAccounts.filter(
          (account) => account.currency === "VES" && !new Prisma.Decimal(account.balance).isZero(),
        ).length;

  const inventoryValue = sum(
    input.products.map((product) => new Prisma.Decimal(product.stock).mul(product.costUsd)),
  );
  const receivables = sum(
    input.pendingAccounts
      .filter((account) => account.type === "RECEIVABLE")
      .map((account) => new Prisma.Decimal(account.balanceUsd)),
  );
  const payables = sum(
    input.pendingAccounts
      .filter((account) => account.type === "PAYABLE")
      .map((account) => new Prisma.Decimal(account.balanceUsd)),
  );
  const assets = bankBalance.plus(inventoryValue).plus(receivables);

  const months = MONTH_LABELS.map((label, index) => {
    const revenue = revenueByMonth[index];
    const productCosts = productCostsByMonth[index];
    const financialExpenses = financialExpensesByMonth[index];
    const grossProfit = revenue.minus(productCosts);
    const netProfit = grossProfit.minus(financialExpenses);

    return {
      label,
      revenue: rounded(revenue),
      productCosts: rounded(productCosts),
      financialExpenses: rounded(financialExpenses),
      grossProfit: rounded(grossProfit),
      netProfit: rounded(netProfit),
    };
  });
  const selectedMonth = months[input.month - 1];

  return {
    month: selectedMonth,
    months,
    capital: {
      bankBalance: rounded(bankBalance),
      inventoryValue: rounded(inventoryValue),
      receivables: rounded(receivables),
      payables: rounded(payables),
      total: rounded(assets.minus(payables)),
    },
    unconvertedCommissions,
    unconvertedBankAccounts,
    uncostedProductMovements,
  };
}
