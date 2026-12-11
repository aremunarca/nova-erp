import { NextResponse } from "next/server";
import { route } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { getSuperAdminFromRequest } from "@/lib/superadmin-auth";

export const GET = route(async (request) => {
  const [count, admin] = await Promise.all([
    prisma.superAdmin.count(),
    getSuperAdminFromRequest(request),
  ]);

  return NextResponse.json({
    needsSetup: count === 0,
    authenticated: Boolean(admin),
    superAdmin: admin
      ? { id: admin.id, email: admin.email, fullName: admin.fullName }
      : null,
  });
});
