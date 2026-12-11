import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { HttpError, route } from "@/lib/http";
import { requireSuperAdmin } from "@/lib/superadmin-auth";

const MAX_BYTES = 2 * 1024 * 1024;
const MIME_TO_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/svg+xml": "svg",
};

export const POST = route(async (request) => {
  await requireSuperAdmin(request);

  const formData = await request.formData().catch(() => null);
  if (!formData) {
    throw new HttpError(400, "Envía el archivo en formato multipart/form-data.");
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    throw new HttpError(400, "No se recibió ningún archivo de imagen.");
  }

  const ext = MIME_TO_EXT[file.type];
  if (!ext) {
    throw new HttpError(400, "Formato no permitido. Usa PNG, JPG, WEBP o SVG.");
  }

  if (file.size === 0 || file.size > MAX_BYTES) {
    throw new HttpError(400, "El logo debe pesar menos de 2 MB.");
  }

  const fileName = `${randomUUID()}.${ext}`;
  const targetDir = path.join(process.cwd(), "public", "uploads", "company-logos");
  await mkdir(targetDir, { recursive: true });
  const buffer = Buffer.from(await file.arrayBuffer());
  await writeFile(path.join(targetDir, fileName), buffer);

  return NextResponse.json({ url: `/uploads/company-logos/${fileName}` }, { status: 201 });
});
