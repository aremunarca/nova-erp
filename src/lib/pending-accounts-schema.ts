import { z } from "zod";

const paymentLineSchema = z.object({
  bankPaymentMethodId: z.string().trim().max(30).nullable().optional(),
  method: z.enum(["CASH", "CARD", "TRANSFER"]),
  currency: z.enum(["VES", "USD"]),
  amountUsd: z.coerce
    .number()
    .finite()
    .positive("El monto debe ser mayor que cero.")
    .max(1_000_000_000)
    .refine(
      (value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.000001,
      "El monto admite hasta 2 decimales.",
    ),
});

export const pendingAccountCreateSchema = z
  .object({
    type: z.enum(["RECEIVABLE", "PAYABLE"]).default("RECEIVABLE"),
    customerId: z.string().trim().max(30).nullable().optional(),
    subjectName: z.string().trim().max(160).nullable().optional(),
    totalUsd: z.coerce
      .number()
      .finite()
      .positive("El monto debe ser mayor que cero.")
      .max(1_000_000_000)
      .refine(
        (value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.000001,
        "El monto admite hasta 2 decimales.",
      ),
    documentNumber: z.string().trim().max(60).nullable().optional(),
    issueDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha de emisión debe tener formato AAAA-MM-DD.")
      .nullable()
      .optional(),
    dueDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha de vencimiento debe tener formato AAAA-MM-DD.")
      .nullable()
      .optional(),
    note: z.string().trim().max(255).nullable().optional(),
    observations: z.string().trim().max(500).nullable().optional(),
  })
  .superRefine((data, context) => {
    if (data.type === "RECEIVABLE" && !data.customerId && !data.subjectName) {
      context.addIssue({
        code: "custom",
        message: "Selecciona un cliente para la cuenta por cobrar.",
        path: ["customerId"],
      });
    }
    if (data.type === "PAYABLE" && !data.subjectName) {
      context.addIssue({
        code: "custom",
        message: "Indica el proveedor o persona para la cuenta por pagar.",
        path: ["subjectName"],
      });
    }
  });

export const pendingAccountPaymentSchema = z.object({
  payments: z.array(paymentLineSchema).min(1, "Agrega al menos un método de pago.").max(20),
  note: z.string().trim().max(500).nullable().optional(),
});

export const pendingAccountSettleSchema = z.object({
  accountIds: z.array(z.string().trim().min(1).max(30)).min(1, "Selecciona al menos una cuenta.").max(100),
  payments: z.array(paymentLineSchema).min(1, "Agrega al menos un método de pago.").max(20),
  note: z.string().trim().max(500).nullable().optional(),
});

export const pendingAccountFollowUpSchema = z.object({
  comment: z.string().trim().min(1, "Escribe un comentario de seguimiento.").max(1000),
  channel: z.enum(["NOTE", "WHATSAPP"]).default("NOTE"),
});
