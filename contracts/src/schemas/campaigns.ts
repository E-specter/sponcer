import { z } from 'zod';
import { City, Niche } from './catalogs';
import { Id, IsoDate, PageQuery, PricePen } from './common';
import {
  DEFAULT_SUGGESTIONS,
  MAX_SUGGESTIONS,
  MAX_BRAND_TARGET_NICHES,
  MAX_CAMPAIGN_CITIES,
  MAX_CAMPAIGN_NAME,
  MAX_SHORT_TEXT,
  MIN_NAME,
} from './limits';

/** Tipos de campaña (ADR-009). Etiquetas en español en el frontend: temporada, general, segmento, otro. */
export const CAMPAIGN_KINDS = ['season', 'general', 'segment', 'other'] as const;
export const CampaignKind = z.enum(CAMPAIGN_KINDS);
export type CampaignKind = z.infer<typeof CampaignKind>;

/** `draft` no admite cotizaciones enviadas; `closed` no admite cotizaciones nuevas. */
export const CampaignStatus = z.enum(['draft', 'active', 'closed']);
export type CampaignStatus = z.infer<typeof CampaignStatus>;

const CalendarDate = z.iso.date();

// Sin defaults: en un PATCH parcial un campo ausente no se toca; `null` o `[]` explícitos lo vacían.
const CampaignFields = z.object({
  name: z.string().trim().min(MIN_NAME).max(MAX_CAMPAIGN_NAME),
  kind: CampaignKind,
  description: z.string().trim().max(MAX_SHORT_TEXT).nullable(),
  startsOn: CalendarDate,
  endsOn: CalendarDate.nullable(),
  budgetPen: PricePen.nullable(),
  targetNiches: z.array(Niche).max(MAX_BRAND_TARGET_NICHES),
  targetCities: z.array(City).max(MAX_CAMPAIGN_CITIES),
});

const endsAfterStart = (c: { startsOn?: string; endsOn?: string | null }) =>
  !c.startsOn || !c.endsOn || c.endsOn >= c.startsOn;
const ENDS_MESSAGE = {
  message: 'La fecha de fin no puede ser anterior al inicio.',
  path: ['endsOn'],
};

/** Solo un perfil `brand` propio crea campañas. Nace en `draft` salvo `activate: true`. */
export const CreateCampaignRequest = CampaignFields.extend({
  description: CampaignFields.shape.description.default(null),
  endsOn: CampaignFields.shape.endsOn.default(null),
  budgetPen: CampaignFields.shape.budgetPen.default(null),
  targetNiches: CampaignFields.shape.targetNiches.default([]),
  targetCities: CampaignFields.shape.targetCities.default([]),
  brandProfileId: Id,
  activate: z.boolean().default(false),
}).refine(endsAfterStart, ENDS_MESSAGE);
export type CreateCampaignRequest = z.infer<typeof CreateCampaignRequest>;

/** Cambios parciales; `status` sigue draft → active → closed (no vuelve atrás). */
export const UpdateCampaignRequest = CampaignFields.partial()
  .extend({ brandProfileId: Id, status: CampaignStatus.optional() })
  .refine(endsAfterStart, ENDS_MESSAGE);
export type UpdateCampaignRequest = z.infer<typeof UpdateCampaignRequest>;

/** Avance de la campaña: cotizaciones por estado y suma de montos aceptados o completados. */
export const CampaignStats = z.object({
  quotes: z.number().int().nonnegative(),
  byStatus: z.record(z.string(), z.number().int().nonnegative()),
  committedPen: z.number().int().nonnegative(),
});
export type CampaignStats = z.infer<typeof CampaignStats>;

export const Campaign = z.object({
  id: Id,
  brandProfileId: Id,
  name: z.string(),
  kind: CampaignKind,
  description: z.string().nullable(),
  startsOn: CalendarDate,
  endsOn: CalendarDate.nullable(),
  budgetPen: PricePen.nullable(),
  targetNiches: z.array(Niche),
  targetCities: z.array(City),
  status: CampaignStatus,
  stats: CampaignStats,
  createdAt: IsoDate,
  updatedAt: IsoDate,
});
export type Campaign = z.infer<typeof Campaign>;

/** Referencia corta para pintar la campaña dentro de una cotización. */
export const CampaignRef = Campaign.pick({ id: true, name: true, kind: true, status: true });
export type CampaignRef = z.infer<typeof CampaignRef>;

export const CampaignsQuery = PageQuery.extend({
  profileId: Id,
  status: CampaignStatus.optional(),
});
export type CampaignsQuery = z.infer<typeof CampaignsQuery>;

export const CampaignQuery = z.object({ profileId: Id });

// ---- Complementos para la presentación final ----

/** Sugeridos para una campaña: creadores compatibles con sus nichos y ciudades objetivo (matching existente). */
export const CampaignSuggestionsQuery = z.object({
  profileId: Id,
  limit: z.coerce.number().int().min(1).max(MAX_SUGGESTIONS).default(DEFAULT_SUGGESTIONS),
});
export type CampaignSuggestionsQuery = z.infer<typeof CampaignSuggestionsQuery>;

/** Métricas de una campaña para el panel de la Empresa. */
export const CampaignMetrics = z.object({
  campaign: CampaignRef,
  budgetPen: PricePen.nullable(),
  /** Suma de montos de cotizaciones aceptadas o completadas. */
  committedPen: z.number().int().nonnegative(),
  quotes: z.number().int().nonnegative(),
  byStatus: z.record(z.string(), z.number().int().nonnegative()),
  /** Aceptadas o completadas / (aceptadas + completadas + rechazadas); null si aún no hay decididas. */
  acceptanceRate: z.number().min(0).max(1).nullable(),
  /** Creadores distintos cotizados en la campaña. */
  creatorsQuoted: z.number().int().nonnegative(),
  /** Suma de seguidores de los creadores con cotización aceptada o completada. */
  estimatedReach: z.number().int().nonnegative(),
});
export type CampaignMetrics = z.infer<typeof CampaignMetrics>;

export const CampaignMetricsQuery = z.object({ profileId: Id });

/** Totales de la marca y una fila por campaña (más recientes primero). */
export const CampaignMetricsSummary = z.object({
  totals: CampaignMetrics.omit({ campaign: true, budgetPen: true }).extend({
    campaigns: z.number().int().nonnegative(),
    budgetPen: z.number().int().nonnegative(),
  }),
  campaigns: z.array(CampaignMetrics),
});
export type CampaignMetricsSummary = z.infer<typeof CampaignMetricsSummary>;
