import { Prisma, type User } from "@/generated/prisma/client";
import { z } from "zod";
import { randomToken, sha256 } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";
import { HttpError } from "@/lib/http";
import { publicUser } from "@/lib/session";

export const ROLES = ["OWNER", "ADMIN", "MANAGER", "ACCOUNTANT", "CASHIER", "VIEWER"] as const;
export const roleSchema = z.enum(ROLES, "Elige un rol");
export const brandIdsSchema = z.array(z.string().min(1)).max(100).transform((ids) => [...new Set(ids)]);

const RESET_TTL_MS = 60 * 60_000;

export const OWNER_NEEDS_COMPANY = "Un dueño necesita al menos una compañia asignada";

export const userInclude = {
  companies: { select: { company: { select: { id: true, name: true } } }, orderBy: { company: { name: "asc" } } },
} satisfies Prisma.UserInclude;

type UserWithBrands = Prisma.UserGetPayload<{ include: typeof userInclude }>;

/** Usuario tal como lo ve el módulo de Usuarios: sin secretos, con sus marcas asignadas. */
export function adminUser(user: UserWithBrands) {
  return { ...publicUser(user), createdAt: user.createdAt, brands: user.companies.map((row) => row.company) };
}

/** Comprueba que las marcas existan; evita un error de clave foránea poco legible. */
export async function assertBrandsExist(tx: Prisma.TransactionClient, companyIds: string[]) {
  if (companyIds.length === 0) return;
  const found = await tx.company.count({ where: { id: { in: companyIds } } });
  if (found !== companyIds.length) throw new HttpError(400, "Alguna de las marcas elegidas no existe");
}

/** Reemplaza las marcas asignadas a un usuario. */
export async function replaceUserBrands(tx: Prisma.TransactionClient, userId: string, companyIds: string[]) {
  await assertBrandsExist(tx, companyIds);
  await tx.companyUser.deleteMany({ where: { userId } });
  if (companyIds.length > 0) await tx.companyUser.createMany({ data: companyIds.map((companyId) => ({ userId, companyId })) });
}

export function uniqueEmail(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new HttpError(409, "Ya existe un usuario con ese correo");
  }
  throw error;
}

/** Invalida los enlaces anteriores y crea uno nuevo de un solo uso, válido una hora. */
export async function createResetLink(user: Pick<User, "id">): Promise<string> {
  const token = randomToken();
  await prisma.$transaction([
    prisma.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } }),
    prisma.passwordResetToken.create({
      data: { tokenHash: sha256(token), userId: user.id, expiresAt: new Date(Date.now() + RESET_TTL_MS) },
    }),
  ]);
  return `${process.env.APP_URL}/restablecer?token=${token}`;
}
