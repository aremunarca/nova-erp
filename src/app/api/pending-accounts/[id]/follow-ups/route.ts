import { databaseNotConfigured } from "@/lib/api-error";
import { sha256 } from "@/lib/crypto";
import { guardSession } from "@/lib/http";
import { bearerToken, verifyAccessToken } from "@/lib/jwt";
import { pendingAccountFollowUpSchema } from "@/lib/pending-accounts-schema";
import { prisma as basePrisma } from "@/lib/prisma";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";
import { readRefreshCookie } from "@/lib/session";

async function resolveCurrentUser(request: Request): Promise<{ id: string; fullName: string } | null> {
  try {
    let userId: string | null = null;
    const token = bearerToken(request.headers.get("authorization"));
    if (token) {
      const claims = await verifyAccessToken(token).catch(() => null);
      if (claims) userId = claims.sub;
    } else {
      const refresh = readRefreshCookie(request);
      if (refresh) {
        const stored = await basePrisma.refreshToken.findUnique({
          where: { tokenHash: sha256(refresh) },
          select: { revoked: true, expiresAt: true, userId: true },
        });
        if (stored && !stored.revoked && stored.expiresAt > new Date()) {
          userId = stored.userId;
        }
      }
    }

    if (!userId) return null;
    const user = await basePrisma.user.findUnique({
      where: { id: userId },
      select: { id: true, fullName: true },
    });
    return user;
  } catch {
    return null;
  }
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }
  const denied = await guardSession(request);
  if (denied) return denied;

  const { id } = await context.params;
  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const account = await prisma.pendingAccount.findUnique({
      where: { id },
      select: {
        id: true,
        followUps: { orderBy: { createdAt: "desc" } },
      },
    });
    if (!account) {
      return Response.json({ error: "Cuenta pendiente no encontrada." }, { status: 404 });
    }

    return Response.json(
      {
        followUps: account.followUps.map((f) => ({
          id: f.id,
          authorName: f.authorName,
          comment: f.comment,
          channel: f.channel,
          createdAt: f.createdAt.toISOString(),
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("GET /api/pending-accounts/[id]/follow-ups failed", error);
    return Response.json({ error: "No se pudo cargar el seguimiento." }, { status: 500 });
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }
  const denied = await guardSession(request);
  if (denied) return denied;

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "El cuerpo de la solicitud debe ser JSON válido." }, { status: 400 });
  }

  const parsed = pendingAccountFollowUpSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Los datos del seguimiento no son válidos." },
      { status: 400 },
    );
  }

  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const account = await prisma.pendingAccount.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!account) {
      return Response.json({ error: "Cuenta pendiente no encontrada." }, { status: 404 });
    }

    const user = await resolveCurrentUser(request);
    const created = await basePrisma.pendingAccountFollowUp.create({
      data: {
        pendingAccountId: id,
        userId: user?.id ?? null,
        authorName: user?.fullName ?? "Usuario",
        comment: parsed.data.comment,
        channel: parsed.data.channel,
      },
      select: {
        id: true,
        authorName: true,
        comment: true,
        channel: true,
        createdAt: true,
      },
    });

    return Response.json(
      {
        followUp: {
          ...created,
          createdAt: created.createdAt.toISOString(),
        },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("POST /api/pending-accounts/[id]/follow-ups failed", error);
    return Response.json({ error: "No se pudo registrar el comentario de seguimiento." }, { status: 500 });
  }
}
