import { z } from "zod";

const saleItemSchema = z.object({
  productId: z.string().trim().min(1).max(30),
  quantity: z.coerce
    .number()
    .finite()
    .positive("La cantidad debe ser mayor que cero.")
    .max(1_000_000)
    .refine(
      (value) => Math.abs(value * 1_000 - Math.round(value * 1_000)) < 0.000001,
      "La cantidad admite hasta 3 decimales.",
    ),
});

const paymentSchema = z.object({
  method: z.enum(["CASH", "CARD", "TRANSFER"]),
  currency: z.enum(["VES", "USD"]),
  amount: z.coerce
    .number()
    .finite()
    .positive("El monto de cada pago debe ser mayor que cero.")
    .max(1_000_000_000)
    .refine(
      (value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.000001,
      "Los pagos admiten hasta 2 decimales.",
    ),
  bankAccountId: z.string().trim().min(1).max(30).nullable().optional(),
  bankPaymentMethodId: z.string().trim().min(1).max(30).nullable().optional(),
  paymentMethodName: z.string().trim().max(80).nullable().optional(),
});

const changeSchema = z.object({
  bankAccountId: z.string().trim().min(1).max(30).nullable().optional(),
  paymentMethodName: z.string().trim().max(80).nullable().optional(),
  currency: z.enum(["VES", "USD"]),
});

export const saleCreateSchema = z
  .object({
    customerId: z.string().trim().min(1).max(30).nullable().optional(),
    paymentCondition: z.enum(["CASH", "CREDIT"]).default("CASH"),
    dueDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha de vencimiento debe tener formato AAAA-MM-DD.")
      .nullable()
      .optional(),
    customExchangeRate: z.coerce.number().finite().positive().max(1_000_000_000).nullable().optional(),
    applyIva: z.boolean().optional().default(false),
    applyIgtf: z.boolean().optional().default(false),
    extraChargeUsd: z.coerce.number().finite().min(0).max(1_000_000_000).optional().default(0),
    notes: z.string().trim().max(255).nullable().optional(),
    change: changeSchema.nullable().optional(),
    items: z.array(saleItemSchema).min(1, "Agrega al menos un producto al pedido.").max(100),
    payments: z.array(paymentSchema).max(20).default([]),
  })
  .superRefine(({ customerId, paymentCondition, items, payments }, context) => {
    if (paymentCondition === "CASH" && payments.length === 0) {
      context.addIssue({
        code: "custom",
        message: "Agrega al menos un medio de pago para ventas de contado.",
        path: ["payments"],
      });
    }

    if (paymentCondition === "CREDIT" && !customerId) {
      context.addIssue({
        code: "custom",
        message: "Selecciona un cliente para registrar una venta a crédito.",
        path: ["customerId"],
      });
    }

    const productIds = new Set<string>();
    for (const [index, item] of items.entries()) {
      if (productIds.has(item.productId)) {
        context.addIssue({
          code: "custom",
          message: "Cada producto debe aparecer una sola vez en el pedido.",
          path: ["items", index, "productId"],
        });
      }
      productIds.add(item.productId);
    }

    for (const [index, payment] of payments.entries()) {
      if (!payment.bankAccountId && payment.method !== "CASH" && payment.currency !== "VES") {
        context.addIssue({
          code: "custom",
          message: "Tarjeta y transferencia solo se registran en bolívares.",
          path: ["payments", index, "currency"],
        });
      }
    }
  });

export type SaleCreateInput = z.infer<typeof saleCreateSchema>;
export type SalePaymentInput = SaleCreateInput["payments"][number];
