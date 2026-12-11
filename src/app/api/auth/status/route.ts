import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { route } from "@/lib/http";
import { getSettings } from "@/lib/settings";

export const GET = route(async () => {
  const [users, { general }] = await Promise.all([prisma.user.count(), getSettings()]);
  return NextResponse.json({ needsSetup: users === 0, registrationOpen: users === 0 || general.registrationOpen });
});
