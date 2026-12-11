import { HttpError } from "@/lib/http";

export class SalesDomainError extends Error {
  constructor(
    message: string,
    readonly status = 409,
  ) {
    super(message);
    this.name = "SalesDomainError";
  }
}

export function salesApiError(error: unknown, context: string) {
  if (error instanceof HttpError) {
    return Response.json({ error: error.message }, { status: error.status, headers: error.headers });
  }
  if (error instanceof SalesDomainError) {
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

  if (code?.startsWith("P10") || code === "P1017") {
    return Response.json(
      { error: "No se pudo conectar con MySQL. Verifica DATABASE_URL y que el servidor esté activo." },
      { status: 503 },
    );
  }

  if (code === "P2003" || code === "P2025" || code === "P2034") {
    return Response.json(
      { error: "Los datos cambiaron mientras se procesaba el pedido. Revisa el carrito e inténtalo de nuevo." },
      { status: 409 },
    );
  }

  return Response.json(
    { error: "No se pudo completar la operación. Revisa los registros del servidor." },
    { status: 500 },
  );
}
