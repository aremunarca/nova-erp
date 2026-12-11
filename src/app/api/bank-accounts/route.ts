import { Prisma } from "@/generated/prisma/client";
import { databaseNotConfigured } from "@/lib/api-error";
import { guardSession } from "@/lib/http";
import { bankAccountCreateSchema } from "@/lib/bank-accounts-schema";
import { fetchBcvRate } from "@/lib/bcv-rate";
import { getRequestTenantPrisma } from "@/lib/prisma-tenant";

export async function GET(request: Request) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }
  const denied = await guardSession(request);
  if (denied) return denied;

  const sp = new URL(request.url).searchParams;
  const status = sp.get("status") ?? "active";
  const q = (sp.get("q") ?? "").trim();

  const where: Prisma.BankAccountWhereInput = {};
  if (status === "active") where.active = true;
  else if (status === "inactive") where.active = false;

  if (q) {
    where.OR = [
      { name: { contains: q } },
      { bankName: { contains: q } },
      { accountNumber: { contains: q } },
    ];
  }

  let bcvRate: string | null = null;
  try {
    bcvRate = (await fetchBcvRate()).rate;
  } catch {
    bcvRate = null;
  }

  try {
    const { prisma } = await getRequestTenantPrisma(request);
    const accounts = await prisma.bankAccount.findMany({
      where,
      include: {
        paymentMethods: { where: { active: true }, orderBy: { createdAt: "asc" } },
        _count: { select: { movements: true } },
      },
      orderBy: [{ active: "desc" }, { createdAt: "asc" }],
    });

    const rateDec = bcvRate ? new Prisma.Decimal(bcvRate) : null;
    let totalUsdDec = new Prisma.Decimal(0);

    const formatted = accounts.map((a) => {
      let equivalentUsd: string | null = null;
      if (a.currency === "USD") {
        if (a.active) totalUsdDec = totalUsdDec.plus(a.balance);
      } else if (rateDec && rateDec.gt(0)) {
        const eq = a.balance.div(rateDec).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
        equivalentUsd = eq.toFixed(2);
        if (a.active) totalUsdDec = totalUsdDec.plus(eq);
      }

      return {
        id: a.id,
        name: a.name,
        bankName: a.bankName,
        accountNumber: a.accountNumber,
        accountType: a.accountType,
        currency: a.currency,
        balance: a.balance.toFixed(2),
        equivalentUsd,
        active: a.active,
        movementsCount: a._count.movements,
        paymentMethods: a.paymentMethods.map((m) => ({
          id: m.id,
          name: m.name,
          commissionPct: m.commissionPct.toFixed(2),
        })),
        createdAt: a.createdAt.toISOString(),
      };
    });

    return Response.json(
      {
        accounts: formatted,
        bcvRate,
        totalUsd: totalUsdDec.toFixed(2),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("GET /api/bank-accounts failed", error);
    return Response.json({ error: "No se pudieron cargar las cuentas bancarias." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!process.env.DATABASE_URL) {
    return databaseNotConfigured();
  }
  const denied = await guardSession(request);
  if (denied) return denied;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "El cuerpo de la solicitud debe ser JSON válido." }, { status: 400 });
  }

  const parsed = bankAccountCreateSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Los datos de la cuenta no son válidos." },
      { status: 400 },
    );
  }

  try {
    const { prisma, companyId } = await getRequestTenantPrisma(request);
    const { name, bankName, accountNumber, accountType, currency, initialBalance, paymentMethods } =
      parsed.data;
    const balanceDec = new Prisma.Decimal(initialBalance.toFixed(2));
    const cleanMethods = paymentMethods.filter((m) => m.name.trim().length > 0);

    const created = await prisma.bankAccount.create({
      data: {
        companyId,
        name,
        bankName,
        accountNumber: accountNumber || null,
        accountType,
        currency,
        balance: balanceDec,
        paymentMethods: cleanMethods.length
          ? {
              create: cleanMethods.map((m) => ({
                name: m.name.trim(),
                commissionPct: new Prisma.Decimal(m.commissionPct.toFixed(2)),
              })),
            }
          : undefined,
        movements: balanceDec.gt(0)
          ? {
              create: {
                companyId,
                type: "IN",
                amount: balanceDec,
                performedBy: "Sistema",
                note: "Saldo inicial",
              },
            }
          : undefined,
      },
      select: { id: true, name: true },
    });

    return Response.json({ account: created }, { status: 201 });
  } catch (error) {
    console.error("POST /api/bank-accounts failed", error);
    return Response.json({ error: "No se pudo crear la cuenta bancaria." }, { status: 500 });
  }
}
