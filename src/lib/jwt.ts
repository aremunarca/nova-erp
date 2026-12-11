import { jwtVerify, SignJWT } from "jose";

// Este módulo lo usa src/proxy.ts: no debe importar Prisma ni módulos de Node.
const ISSUER = "report-marketing";
const ACCESS_TOKEN_TTL = "15m";

export type AccessClaims = { sub: string; role: string; tv: number };

function secret(): Uint8Array {
  const value = process.env.JWT_SECRET;
  if (!value || value.length < 32) throw new Error("JWT_SECRET debe tener al menos 32 caracteres");
  return new TextEncoder().encode(value);
}

export function signAccessToken(claims: AccessClaims): Promise<string> {
  return new SignJWT({ role: claims.role, tv: claims.tv })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setIssuer(ISSUER)
    .setIssuedAt()
    .setExpirationTime(ACCESS_TOKEN_TTL)
    .sign(secret());
}

export async function verifyAccessToken(token: string): Promise<AccessClaims> {
  const { payload } = await jwtVerify(token, secret(), { issuer: ISSUER, algorithms: ["HS256"] });
  if (!payload.sub || typeof payload.role !== "string" || typeof payload.tv !== "number") {
    throw new Error("Token incompleto");
  }
  return { sub: payload.sub, role: payload.role, tv: payload.tv };
}

export function bearerToken(header: string | null): string | null {
  const match = header?.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
}
