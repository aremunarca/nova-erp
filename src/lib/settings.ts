import { z } from "zod";
import { decrypt, encrypt } from "@/lib/crypto";

const metricName = z.string().trim().regex(/^[a-z0-9_]*$/, "Nombre de métrica inválido");
const weight = z.number().min(0).max(1000);

const generalSchema = z.object({
  timezone: z.string().min(1).default("America/Caracas"),
  registrationOpen: z.boolean().default(false),
  historyDays: z.number().int().min(1).max(365).default(90),
  refreshDays: z.number().int().min(1).max(365).default(30),
  syncLockMinutes: z.number().int().min(1).max(240).default(15),
});

const scheduleSchema = z.object({
  enabled: z.boolean().default(true),
  intervalHours: z.number().int().min(1, "El mínimo es 1 hora").max(168, "El máximo es 168 horas").default(6),
});

const metaSchema = z.object({
  appId: z.string().trim().default(""),
  appSecret: z.string().default(""),
  graphVersion: z.string().trim().regex(/^v\d+\.\d+$/, "Versión inválida, usa por ejemplo v26.0").default("v26.0"),
  scopes: z.array(z.string().trim().min(1)).default([
    "ads_management",
    "ads_read",
    "business_management",
    "instagram_basic",
    "instagram_manage_insights",
    "pages_read_engagement",
    "pages_read_user_content",
    "pages_show_list",
    "public_profile",
    "read_insights",
  ]),
  igAccount: z.object({
    reach: metricName.default("reach"),
    views: metricName.default("views"),
    interactions: metricName.default("total_interactions"),
    profileViews: metricName.default("profile_links_taps"),
  }).prefault({}),
  igMedia: z.object({
    reach: metricName.default("reach"),
    views: metricName.default("views"),
    saves: metricName.default("saved"),
    shares: metricName.default("shares"),
  }).prefault({}),
  fbPage: z.object({
    reach: metricName.default("page_total_media_view_unique"),
    views: metricName.default("page_media_view"),
    interactions: metricName.default("page_post_engagements"),
  }).prefault({}),
  fbPost: z.object({
    reach: metricName.default("post_total_media_view_unique"),
    views: metricName.default("post_media_view"),
  }).prefault({}),
});

const adsSchema = z.object({
  // Acciones de Meta que cuentan como conversión. No conviene repetir una acción agregada y sus partes.
  conversionActions: z.array(z.string().trim().min(1)).min(1, "Indica al menos una acción").default([
    "onsite_conversion.messaging_conversation_started_7d",
    "lead",
  ]),
});

const aiSchema = z.object({
  systemPrompt: z.string().trim().min(10, "Escribe el prompt").max(20_000).default(
    "Eres especialista en marketing digital para marcas de motos y repuestos en Venezuela. Con los datos de la marca, entrega en español: 1) un diagnóstico breve de lo que funciona y lo que no, citando cifras; 2) entre 3 y 5 acciones concretas para el próximo mes, priorizadas por impacto; 3) ideas de contenido basadas en las publicaciones con mejor rendimiento; 4) recomendaciones de pauta si hay datos de inversión. No inventes cifras: si falta un dato, dilo.",
  ),
});

const tiktokSchema = z.object({
  clientKey: z.string().trim().default(""),
  clientSecret: z.string().default(""),
  scopes: z.array(z.string().trim().min(1)).default(["user.info.basic", "user.info.profile", "user.info.stats", "video.list"]),
});

const weightsSchema = z.object({
  likes: weight.default(1),
  comments: weight.default(2.5),
  shares: weight.default(4),
  saves: weight.default(4),
  views: weight.default(0.1),
});

const smtpSchema = z.object({
  host: z.string().trim().default(""),
  port: z.number().int().min(1).max(65535).default(587),
  secure: z.boolean().default(false),
  user: z.string().trim().default(""),
  password: z.string().default(""),
  from: z.string().trim().default(""),
});

export const SECTIONS = {
  general: generalSchema,
  schedule: scheduleSchema,
  meta: metaSchema,
  ads: adsSchema,
  ai: aiSchema,
  tiktok: tiktokSchema,
  weights: weightsSchema,
  smtp: smtpSchema,
};

export type Section = keyof typeof SECTIONS;
export type Settings = { [K in Section]: z.output<(typeof SECTIONS)[K]> };
export type Weights = Settings["weights"];

const SECRET_FIELDS: { [K in Section]?: string } = {
  meta: "appSecret",
  tiktok: "clientSecret",
  smtp: "password",
};

export function isSection(value: string): value is Section {
  return value in SECTIONS;
}

const inMemorySettings = new Map<Section, Record<string, unknown>>();

export async function getSettings(): Promise<Settings> {
  const result = {} as Record<Section, unknown>;
  for (const section of Object.keys(SECTIONS) as Section[]) {
    const value = { ...(inMemorySettings.get(section) ?? {}) };
    const field = SECRET_FIELDS[section];
    if (field && typeof value[field] === "string" && value[field]) value[field] = decrypt(value[field]);
    result[section] = SECTIONS[section].parse(value);
  }
  return result as Settings;
}

/** Versión para el navegador: los secretos nunca salen del servidor. */
export function maskSettings(settings: Settings) {
  const masked: Record<string, unknown> = {};
  for (const section of Object.keys(SECTIONS) as Section[]) {
    const value = { ...settings[section] } as Record<string, unknown>;
    const field = SECRET_FIELDS[section];
    if (field) {
      value.hasSecret = Boolean(value[field]);
      value[field] = "";
    }
    masked[section] = value;
  }
  return masked;
}

/** Un secreto vacío significa "conservar el actual". */
export async function saveSection(section: Section, input: unknown) {
  const parsed = SECTIONS[section].parse(input) as Record<string, unknown>;
  const field = SECRET_FIELDS[section];
  if (field) {
    const current = (await getSettings())[section] as Record<string, unknown>;
    const secret = (parsed[field] as string) || (current[field] as string);
    parsed[field] = secret ? encrypt(secret) : "";
  }
  inMemorySettings.set(section, parsed);
}
