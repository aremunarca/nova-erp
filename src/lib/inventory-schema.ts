import { z } from "zod";

const textOrNull = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null)
    .nullable()
    .optional()
    .default(null);

const decimalString = (
  scale: number,
  allowZero: boolean,
  maximum = 99_999_999_999,
) =>
  z
    .string()
    .trim()
    .regex(new RegExp(`^\\d+(?:\\.\\d{1,${scale}})?$`), `Usa hasta ${scale} decimales.`)
    .refine((value) => {
      const number = Number(value);
      return (
        Number.isFinite(number) &&
        number <= maximum &&
        (allowZero ? number >= 0 : number > 0)
      );
    }, allowZero ? "El valor debe ser válido y no puede ser negativo." : "El valor debe ser válido y mayor que cero.");

const componentSchema = z.object({
  productId: z.string().trim().min(1).max(30),
  quantity: decimalString(3, false),
});

const productFields = {
  sku: textOrNull(80),
  name: z.string().trim().min(1, "El nombre es obligatorio.").max(160),
  category: textOrNull(100),
  location: textOrNull(100),
  type: z.enum(["GOODS", "RAW_MATERIAL", "RECIPE", "SERVICE"]),
  unit: z.string().trim().min(1).max(24),
  costUsd: decimalString(6, true, 99_999_999),
  priceUsd: decimalString(6, false, 99_999_999),
  recipeComponents: z.array(componentSchema).max(100).default([]),
};

function validateRecipe(
  input: { type: string; recipeComponents: { productId: string }[] },
  context: z.RefinementCtx,
) {
  if (input.type === "RECIPE" && input.recipeComponents.length === 0) {
    context.addIssue({
      code: "custom",
      message: "Agrega al menos un ingrediente a la receta o combo.",
      path: ["recipeComponents"],
    });
  }
  if (input.type !== "RECIPE" && input.recipeComponents.length > 0) {
    context.addIssue({
      code: "custom",
      message: "Solo las recetas y combos pueden tener ingredientes.",
      path: ["recipeComponents"],
    });
  }

  const productIds = new Set<string>();
  for (const [index, component] of input.recipeComponents.entries()) {
    if (productIds.has(component.productId)) {
      context.addIssue({
        code: "custom",
        message: "Cada ingrediente debe aparecer una sola vez.",
        path: ["recipeComponents", index, "productId"],
      });
    }
    productIds.add(component.productId);
  }
}

export const inventoryProductCreateSchema = z
  .object({
    ...productFields,
    stock: decimalString(3, true).default("0"),
  })
  .superRefine(validateRecipe);

export const inventoryProductUpdateSchema = z
  .object(productFields)
  .superRefine(validateRecipe);

export const stockMovementSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("IN"),
    productId: z.string().trim().min(1).max(30),
    quantity: decimalString(3, false),
    unitCostUsd: decimalString(6, true).optional(),
    note: textOrNull(255),
  }),
  z.object({
    type: z.literal("OUT"),
    productId: z.string().trim().min(1).max(30),
    quantity: decimalString(3, false),
    note: textOrNull(255),
  }),
  z.object({
    type: z.literal("TRANSFER"),
    productId: z.string().trim().min(1).max(30),
    toLocation: z.string().trim().min(1).max(100),
    note: textOrNull(255),
  }),
]);

export const manufactureSchema = z.object({
  productId: z.string().trim().min(1).max(30),
  quantity: decimalString(3, false),
  note: textOrNull(255),
});

export type InventoryProductCreateInput = z.infer<typeof inventoryProductCreateSchema>;
export type InventoryProductUpdateInput = z.infer<typeof inventoryProductUpdateSchema>;
