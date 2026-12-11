import { prisma } from "@/lib/prisma";
import { sha256 } from "@/lib/crypto";
import { bearerToken, verifyAccessToken } from "@/lib/jwt";
import { readRefreshCookie } from "@/lib/session";

// Lista exacta de los modelos que tienen companyId en schema.prisma
const TENANT_MODELS = new Set([
  "Customer",
  "Seller",
  "Product",
  "Sale",
  "InventoryMovement",
  "PendingAccount",
  "BankAccount",
  "BankMovement",
  "Expense",
]);

/**
 * Resuelve el companyId de la solicitud actual:
 * 1) Si llega un JWT válido en Authorization: Bearer, usa `activeCompanyId` o la primera empresa asignada al usuario.
 * 2) Si no hay token (o aún no se ha creado empresa), usa la primera empresa activa o crea "Empresa Principal".
 */
export async function resolveCompanyId(request?: Request): Promise<string> {
  if (request) {
    let userId: string | null = null;
    const token = bearerToken(request.headers.get("authorization"));
    if (token) {
      const claims = await verifyAccessToken(token).catch(() => null);
      if (claims) userId = claims.sub;
    } else {
      const refresh = readRefreshCookie(request);
      if (refresh) {
        const stored = await prisma.refreshToken.findUnique({
          where: { tokenHash: sha256(refresh) },
          select: { revoked: true, expiresAt: true, userId: true },
        });
        if (stored && !stored.revoked && stored.expiresAt > new Date()) {
          userId = stored.userId;
        }
      }
    }

    if (userId) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          activeCompanyId: true,
          companies: { where: { active: true }, select: { companyId: true }, orderBy: { isDefault: "desc" }, take: 1 },
        },
      });
      const fromUser = user?.activeCompanyId ?? user?.companies[0]?.companyId;
      if (fromUser) return fromUser;
    }
  }

  const existing = await prisma.company.findFirst({
    where: { active: true },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (existing) return existing.id;

  const created = await prisma.company.create({
    data: { name: "Empresa Principal", baseCurrency: "USD" },
    select: { id: true },
  });
  return created.id;
}

/**
 * Devuelve un cliente de Prisma aislado exclusivamente para una empresa.
 */
export function getTenantPrisma(companyId: string) {
  if (!companyId) {
    throw new Error("Se requiere un companyId válido para acceder a los datos de la empresa.");
  }

  return prisma.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!model || !TENANT_MODELS.has(model)) {
            return query(args);
          }

          if (
            operation === "findMany" ||
            operation === "findFirst" ||
            operation === "findFirstOrThrow" ||
            operation === "count" ||
            operation === "aggregate" ||
            operation === "groupBy" ||
            operation === "updateMany" ||
            operation === "deleteMany"
          ) {
            args.where = { ...args.where, companyId };
          }

          if (operation === "findUnique" || operation === "findUniqueOrThrow") {
            const hasCompositeCompanyKey = Object.keys(args.where ?? {}).some((key) =>
              key.startsWith("companyId_"),
            );
            if (hasCompositeCompanyKey) {
              return query(args);
            }
            const targetOp = operation === "findUnique" ? "findFirst" : "findFirstOrThrow";
            // @ts-expect-error - Redirección dinámica segura de operación
            return prisma[model[0].toLowerCase() + model.slice(1)][targetOp]({
              ...args,
              where: { ...args.where, companyId },
            });
          }

          if (operation === "update" || operation === "delete") {
            args.where = { ...args.where, companyId };
          }

          if (operation === "create") {
            args.data = { ...args.data, companyId } as typeof args.data;
          }

          if (operation === "createMany") {
            if (Array.isArray(args.data)) {
              args.data = args.data.map((item) => ({
                ...item,
                companyId,
              })) as typeof args.data;
            } else if (args.data) {
              args.data = { ...args.data, companyId } as typeof args.data;
            }
          }

          if (operation === "upsert") {
            args.where = { ...args.where, companyId };
            args.create = { ...args.create, companyId } as typeof args.create;
          }

          return query(args);
        },
      },
    },
  });
}

export type TenantPrismaClient = ReturnType<typeof getTenantPrisma>;
export type TenantTransactionClient = Parameters<Parameters<TenantPrismaClient["$transaction"]>[0]>[0];

/**
 * Resuelve la compañía de la solicitud y devuelve su cliente Prisma aislado.
 */
export async function getRequestTenantPrisma(request?: Request) {
  const companyId = await resolveCompanyId(request);
  return {
    companyId,
    prisma: getTenantPrisma(companyId),
  };
}

/**
 * Cliente de Prisma sin filtro por compañía, exclusivo para el panel y endpoints de SuperAdmin.
 */
export function getSuperAdminPrisma() {
  return prisma;
}
