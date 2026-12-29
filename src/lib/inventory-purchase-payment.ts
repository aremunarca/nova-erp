import { Prisma } from "@/generated/prisma/client";
import { InventoryDomainError } from "@/lib/inventory-api-error";
import type { InventoryPurchasePaymentInput } from "@/lib/inventory-schema";
import type { TenantTransactionClient } from "@/lib/prisma-tenant";

export async function applyInventoryPurchasePayment(
  tx: Prisma.TransactionClient | TenantTransactionClient,
  params: {
    companyId: string;
    productName: string;
    quantity: Prisma.Decimal;
    unit: string;
    unitCostUsd: Prisma.Decimal;
    payment?: InventoryPurchasePaymentInput;
    bcvRate: string | null;
  },
) {
  const { companyId, productName, quantity, unit, unitCostUsd, payment, bcvRate } = params;
  if (!payment || payment.mode === "NONE") return;

  const totalUsd = quantity.mul(unitCostUsd).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  if (totalUsd.lte(0)) {
    throw new InventoryDomainError(
      "Para registrar un pago o cuenta por pagar, la cantidad y el costo unitario deben ser mayores a 0.",
      400,
    );
  }

  const rateDec = bcvRate && Number(bcvRate) > 0 ? new Prisma.Decimal(bcvRate) : null;
  const qtyText = quantity.toFixed(3).replace(/\.?0+$/, "");
  const defaultNote = `Compra de inventario: ${productName} (${qtyText} ${unit})`;
  const note = payment.note || defaultNote;

  if (payment.mode === "CASH") {
    const account = await tx.bankAccount.findFirst({
      where: { id: payment.bankAccountId, active: true },
    });
    if (!account) {
      throw new InventoryDomainError("La cuenta bancaria seleccionada no está disponible.", 404);
    }

    let debitAmount = totalUsd;
    if (account.currency === "VES") {
      if (!rateDec) {
        throw new InventoryDomainError(
          "No se pudo obtener la tasa BCV para descontar de una cuenta en bolívares.",
          503,
        );
      }
      debitAmount = totalUsd.mul(rateDec).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    }

    if (account.balance.lt(debitAmount)) {
      throw new InventoryDomainError(
        `Saldo insuficiente en ${account.name} para descontar la compra.`,
        400,
      );
    }

    await tx.bankAccount.update({
      where: { id: account.id },
      data: {
        balance: account.balance.minus(debitAmount),
        movements: {
          create: {
            companyId,
            type: "OUT",
            amount: debitAmount,
            commission: new Prisma.Decimal(0),
            exchangeRate: rateDec,
            performedBy: "Usuario",
            note,
          },
        },
      },
    });
    return;
  }

  // CREDIT -> Cuenta por pagar al proveedor
  const totalBs = rateDec
    ? totalUsd.mul(rateDec).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
    : new Prisma.Decimal(0);

  const todayUtc = new Date();
  todayUtc.setUTCHours(0, 0, 0, 0);

  let dueDate: Date | null = null;
  if (typeof payment.dueDays === "number" && Number.isFinite(payment.dueDays)) {
    dueDate = new Date(todayUtc.getTime() + payment.dueDays * 86_400_000);
  }

  const nextNumber =
    ((await tx.pendingAccount.aggregate({ where: { companyId }, _max: { number: true } }))._max
      .number ?? 0) + 1;

  await tx.pendingAccount.create({
    data: {
      companyId,
      number: nextNumber,
      type: "PAYABLE",
      subjectName: payment.supplierName,
      status: "PENDING",
      totalUsd,
      totalBs,
      paidUsd: new Prisma.Decimal(0),
      paidBs: new Prisma.Decimal(0),
      balanceUsd: totalUsd,
      balanceBs: totalBs,
      issueDate: todayUtc,
      dueDate,
      note:
        payment.note ||
        `Cuenta por pagar generada por ingreso a inventario del ítem ${productName} (${qtyText} ${unit})`,
    },
  });
}
