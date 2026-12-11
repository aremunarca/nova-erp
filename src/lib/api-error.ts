import { HttpError } from "@/lib/http";

export function apiError(error: unknown, context: string) {
  if (error instanceof HttpError) {
    return Response.json({ error: error.message }, { status: error.status, headers: error.headers });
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
    return Response.json(
      { error: "Ya existe un cliente con ese documento o correo." },
      { status: 409 },
    );
  }

  if (code === "P2025") {
    return Response.json({ error: "No se encontró el cliente solicitado." }, { status: 404 });
  }

  if (code?.startsWith("P10") || code === "P1017") {
    return Response.json(
      { error: "No se pudo conectar con MySQL. Verifica DATABASE_URL y que el servidor esté activo." },
      { status: 503 },
    );
  }

  return Response.json(
    { error: "Ocurrió un error interno. Revisa los registros del servidor." },
    { status: 500 },
  );
}

export function databaseNotConfigured() {
  return Response.json(
    { error: "Falta DATABASE_URL. Copia .env.example a .env y configura la conexión MySQL." },
    { status: 503 },
  );
}
