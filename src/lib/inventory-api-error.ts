import { HttpError } from "@/lib/http";

export class InventoryDomainError extends Error {
  constructor(
    message: string,
    readonly status = 409,
  ) {
    super(message);
    this.name = "InventoryDomainError";
  }
}

export function inventoryApiError(error: unknown, context: string) {
  if (error instanceof HttpError) {
    return Response.json({ error: error.message }, { status: error.status, headers: error.headers });
  }
  if (error instanceof InventoryDomainError) {
    return Response.json({ error: error.message }, { status: error.status });
  }

  console.error(context, error);
  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
      ? error.code
      : undefined;

  if (code === "P2002") {
    return Response.json({ error: "Ya existe un producto con ese SKU." }, { status: 409 });
  }
  if (code === "P2025") {
    return Response.json({ error: "No se encontró el producto solicitado." }, { status: 404 });
  }
  if (code === "P2003" || code === "P2034") {
    return Response.json(
      { error: "El inventario cambió mientras se procesaba la operación. Actualiza e inténtalo de nuevo." },
      { status: 409 },
    );
  }
  if (code?.startsWith("P10") || code === "P1017") {
    return Response.json(
      { error: "No se pudo conectar con MySQL. Verifica DATABASE_URL y que el servidor esté activo." },
      { status: 503 },
    );
  }

  return Response.json(
    { error: "No se pudo completar la operación de inventario. Revisa los registros del servidor." },
    { status: 500 },
  );
}
