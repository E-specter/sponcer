import { z } from 'zod';
import { Id, IgHandle, IsoDate, PageQuery } from './common';
import { MAX_REASON_LENGTH, MAX_SEARCH_QUERY, MIN_NAME } from './limits';
import { Niche, ProfileRole } from './catalogs';
import { ProfileDetail, ProfileSummary } from './profiles';
import { IgProfileSnapshot } from './instagram';

/** Estado de un pedido de exclusión (Ley 29733, derechos ARCO). */
export const RemovalStatus = z.enum(['pending', 'applied', 'rejected']);
export type RemovalStatus = z.infer<typeof RemovalStatus>;

export const RemovalRequestItem = z.object({
  id: Id,
  igHandle: IgHandle,
  email: z.email(),
  reason: z.string().nullable(),
  status: RemovalStatus,
  createdAt: IsoDate,
  reviewedAt: IsoDate.nullable(),
  reviewNote: z.string().nullable(),
  /** Ficha afectada, si existe (null si el handle nunca se ingirió). */
  profile: ProfileSummary.nullable(),
});
export type RemovalRequestItem = z.infer<typeof RemovalRequestItem>;

export const AdminRemovalsQuery = PageQuery.extend({ status: RemovalStatus.optional() });

/** `apply` retira la ficha (borra snapshots, clasificación, embedding y fotos, y bloquea el handle); `reject` la mantiene. */
export const ReviewRemovalRequest = z.object({
  decision: z.enum(['apply', 'reject']),
  note: z.string().trim().max(MAX_REASON_LENGTH).optional(),
});
export type ReviewRemovalRequest = z.infer<typeof ReviewRemovalRequest>;

// ---- Altas manuales de administración (F6, ADR-008) ----

/** Ingiere y clasifica una cuenta pública profesional como ficha previa sin dueño. */
export const AdminAddProfileRequest = z.object({
  handle: IgHandle,
  role: ProfileRole.default('creator'),
});
export type AdminAddProfileRequest = z.infer<typeof AdminAddProfileRequest>;

export const InviteUserRequest = z.object({ email: z.email() });
export type InviteUserRequest = z.infer<typeof InviteUserRequest>;

/** `sent`: se envió el correo de invitación; `already_registered`: el correo ya tenía cuenta (se le reenvía el enlace de acceso). */
export const Invitation = z.object({
  email: z.email(),
  status: z.enum(['sent', 'already_registered']),
  invitedAt: IsoDate,
});
export type Invitation = z.infer<typeof Invitation>;

/** `env`: definido en ADMIN_EMAILS (solo se quita editando el .env); `app`: nombrado desde el panel. */
export const AdminEntry = z.object({
  email: z.email(),
  source: z.enum(['env', 'app']),
  grantedAt: IsoDate.nullable(),
  grantedBy: z.email().nullable(),
});
export type AdminEntry = z.infer<typeof AdminEntry>;

export const AdminEmailRequest = z.object({ email: z.email() });
export type AdminEmailRequest = z.infer<typeof AdminEmailRequest>;

// ---- F9: datos reales para la demo y gestión de activos (ADR-010) ----

/** De dónde salen los datos del perfil: Apify (real) o fixtures (ficticio). */
export const ProfileSource = z.enum(['real', 'ficticio']);
export type ProfileSource = z.infer<typeof ProfileSource>;

export const AdminProfilesQuery = PageQuery.extend({
  q: z.string().trim().min(1).max(MAX_SEARCH_QUERY).optional(),
  role: ProfileRole.optional(),
  source: ProfileSource.optional(),
  owned: z.stringbool().optional(),
});
export type AdminProfilesQuery = z.infer<typeof AdminProfilesQuery>;

export const AdminProfileRow = z.object({
  profile: ProfileSummary,
  source: ProfileSource,
  /** Correo de la cuenta dueña (solo visible para administradores); null si es ficha previa. */
  ownerEmail: z.email().nullable(),
  simulatedClaim: z.boolean(),
  niches: z.array(Niche),
  followers: z.number().int().nonnegative(),
  postsStored: z.number().int().nonnegative(),
  fetchedAt: IsoDate.nullable(),
});
export type AdminProfileRow = z.infer<typeof AdminProfileRow>;

export const AdminRemoveProfileRequest = z.object({
  reason: z.string().trim().min(MIN_NAME).max(MAX_REASON_LENGTH),
});
export type AdminRemoveProfileRequest = z.infer<typeof AdminRemoveProfileRequest>;

export const AdminRemovedCount = z.object({ removed: z.number().int().nonnegative() });
export type AdminRemovedCount = z.infer<typeof AdminRemovedCount>;

/**
 * Asigna un perfil a una cuenta demo SIN verificación del titular (simulación, ADR-010).
 * El rol debe coincidir con el tipo de cuenta; el perfil queda con simulatedClaim = true.
 */
export const AdminAssignProfileRequest = z.object({ email: z.email() });
export type AdminAssignProfileRequest = z.infer<typeof AdminAssignProfileRequest>;

/** Consumo de Apify del mes en curso. `usageUsd`/`limitUsd` null si la API de Apify no respondió. */
export const ApifyUsage = z.object({
  ingestionsThisMonth: z.number().int().nonnegative(),
  usageUsd: z.number().nonnegative().nullable(),
  limitUsd: z.number().nonnegative().nullable(),
  checkedAt: IsoDate,
});
export type ApifyUsage = z.infer<typeof ApifyUsage>;

// ---- F10: revisión manual de cuentas no profesionales (ADR-011) ----

export const ReviewStatus = z.enum(['pending', 'approved', 'rejected']);
export type ReviewStatus = z.infer<typeof ReviewStatus>;

/**
 * Resultado de la carga de un @handle por un admin: la ficha creada o, si la cuenta es pública
 * pero no profesional, enviada a revisión manual en lugar de descartarse.
 */
export const AdminAddProfileResult = z.discriminatedUnion('status', [
  z.object({ status: z.literal('created'), profile: ProfileDetail }),
  z.object({ status: z.literal('in_review'), reviewId: Id, handle: IgHandle }),
]);
export type AdminAddProfileResult = z.infer<typeof AdminAddProfileResult>;

export const AdminReviewsQuery = PageQuery.extend({ status: ReviewStatus.default('pending') });
export type AdminReviewsQuery = z.infer<typeof AdminReviewsQuery>;

/** Cuenta en revisión: datos públicos guardados al ingerirla, para decidir sin volver a llamar a Apify. */
export const ReviewItem = z.object({
  id: Id,
  handle: IgHandle,
  /** Rol pedido en la carga; el admin puede cambiarlo al aprobar. */
  role: ProfileRole,
  reason: z.enum(['not_professional']),
  status: ReviewStatus,
  snapshot: IgProfileSnapshot,
  requestedBy: z.email(),
  decidedBy: z.email().nullable(),
  createdAt: IsoDate,
  decidedAt: IsoDate.nullable(),
});
export type ReviewItem = z.infer<typeof ReviewItem>;

export const ReviewDecisionRequest = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('approve'), role: ProfileRole }),
  z.object({ decision: z.literal('reject') }),
]);
export type ReviewDecisionRequest = z.infer<typeof ReviewDecisionRequest>;

/** `profile` solo al aprobar: la ficha previa creada a partir del snapshot guardado. */
export const ReviewDecisionResult = z.object({
  review: ReviewItem,
  profile: ProfileSummary.nullable(),
});
export type ReviewDecisionResult = z.infer<typeof ReviewDecisionResult>;
