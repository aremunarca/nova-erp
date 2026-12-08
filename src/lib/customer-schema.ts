import { z } from "zod";

const optionalText = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .optional()
    .transform((value) => (value ? value : null));

export const customerCreateSchema = z.object({
  name: z.string().trim().min(2, "El nombre debe tener al menos 2 caracteres.").max(160),
  documentId: optionalText(32),
  phone: optionalText(40),
  email: z
    .union([z.string().trim().email("El correo no es válido.").max(191), z.literal("")])
    .optional()
    .transform((value) => (value ? value.toLowerCase() : null)),
  address: optionalText(255),
});

export const customerUpdateSchema = customerCreateSchema.extend({
  active: z.boolean(),
});

export const customerImportSchema = z
  .array(customerCreateSchema)
  .min(1, "El archivo no contiene clientes.")
  .max(500, "Solo se pueden importar hasta 500 clientes por archivo.");

export type CustomerInput = z.infer<typeof customerCreateSchema>;
