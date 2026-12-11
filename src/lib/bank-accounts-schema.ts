import { z } from "zod";

const moneyAmount = z.coerce
  .number()
  .finite()
  .positive("El monto debe ser mayor que cero.")
  .max(1_000_000_000)
  .refine(
    (value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.000001,
    "El monto admite hasta 2 decimales.",
  );

export const bankAccountCreateSchema = z.object({
  name: z.string().trim().min(1, "El nombre de la cuenta es obligatorio.").max(120),
  bankName: z.string().trim().min(1, "El nombre del banco o plataforma es obligatorio.").max(120),
  accountNumber: z.string().trim().max(60).nullable().optional(),
  accountType: z.enum(["CHECKING", "SAVINGS", "CASH", "DIGITAL"]).default("CHECKING"),
  currency: z.enum(["VES", "USD"]).default("VES"),
  initialBalance: z.coerce
    .number()
    .finite()
    .min(0, "El saldo inicial no puede ser negativo.")
    .max(1_000_000_000)
    .refine(
      (value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.000001,
      "El saldo admite hasta 2 decimales.",
    )
    .default(0),
  paymentMethods: z
    .array(
      z.object({
        name: z.string().trim().min(1, "El nombre del método de pago es obligatorio.").max(80),
        commissionPct: z.coerce.number().finite().min(0).max(100).default(0),
      }),
    )
    .max(20)
    .optional()
    .default([]),
});

export const bankAccountUpdateSchema = z.object({
  name: z.string().trim().min(1, "El nombre de la cuenta es obligatorio.").max(120).optional(),
  bankName: z.string().trim().min(1, "El nombre del banco o plataforma es obligatorio.").max(120).optional(),
  accountNumber: z.string().trim().max(60).nullable().optional(),
  accountType: z.enum(["CHECKING", "SAVINGS", "CASH", "DIGITAL"]).optional(),
  active: z.boolean().optional(),
});

export const bankMovementCreateSchema = z.object({
  type: z.enum(["IN", "OUT"]),
  amount: moneyAmount,
  commission: z.coerce.number().finite().min(0).max(1_000_000_000).default(0),
  reference: z.string().trim().max(80).nullable().optional(),
  note: z.string().trim().max(255).nullable().optional(),
});

export const bankTransferSchema = z
  .object({
    fromAccountId: z.string().trim().min(1, "Selecciona la cuenta de origen.").max(30),
    toAccountId: z.string().trim().min(1, "Selecciona la cuenta de destino.").max(30),
    amount: moneyAmount,
    exchangeRate: z.coerce.number().finite().positive().nullable().optional(),
    note: z.string().trim().max(255).nullable().optional(),
  })
  .refine((data) => data.fromAccountId !== data.toAccountId, {
    message: "Las cuentas de origen y destino deben ser distintas.",
    path: ["toAccountId"],
  });

export const bankPaymentMethodCreateSchema = z.object({
  bankAccountId: z.string().trim().min(1, "Selecciona la cuenta bancaria.").max(30),
  name: z.string().trim().min(1, "El nombre del método de pago es obligatorio.").max(80),
  commissionPct: z.coerce.number().finite().min(0).max(100).default(0),
});
