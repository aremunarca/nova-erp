import { sha256 } from "@/lib/crypto";
import { HttpError } from "@/lib/http";

export const WINDOW_MINUTES = 15;
const WINDOW_MS = WINDOW_MINUTES * 60_000;

export type Hit = { key: string; count: number; limit: number; lockedUntil: Date | null };

type Bucket = { count: number; windowStart: number; lockedUntil: number | null };
const buckets = new Map<string, Bucket>();

export function limitKey(scope: string, value: string): string {
  return `${scope}:${sha256(value)}`;
}

/** Suma un intento en memoria dentro de la ventana de 15 minutos. */
export async function consume(key: string, limit: number): Promise<Hit> {
  const now = Date.now();
  const prev = buckets.get(key);
  if (!prev || now - prev.windowStart >= WINDOW_MS) {
    buckets.set(key, { count: 1, windowStart: now, lockedUntil: null });
    return { key, count: 1, limit, lockedUntil: null };
  }
  prev.count += 1;
  return {
    key,
    count: prev.count,
    limit,
    lockedUntil: prev.lockedUntil ? new Date(prev.lockedUntil) : null,
  };
}

export function isLocked(hit: Hit): boolean {
  return hit.count > hit.limit || (hit.lockedUntil !== null && hit.lockedUntil > new Date());
}

export async function lock(key: string): Promise<void> {
  const bucket = buckets.get(key);
  const until = Date.now() + WINDOW_MS;
  if (bucket) bucket.lockedUntil = until;
  else buckets.set(key, { count: 1, windowStart: Date.now(), lockedUntil: until });
}

export async function clear(key: string): Promise<void> {
  buckets.delete(key);
}

export function tooManyRequests(): HttpError {
  return new HttpError(429, "Demasiados intentos. Vuelve a intentarlo en 15 minutos.", {
    "Retry-After": String(WINDOW_MINUTES * 60),
  });
}

/** Límite simple para endpoints públicos que no son el login. */
export async function enforce(scope: string, value: string, limit: number): Promise<void> {
  const hit = await consume(limitKey(scope, value), limit);
  if (isLocked(hit)) throw tooManyRequests();
}
