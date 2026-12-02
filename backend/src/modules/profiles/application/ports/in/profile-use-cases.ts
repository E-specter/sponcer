import type {
  AdminAddProfileResult,
  AdminProfileRow,
  AdminProfilesQuery,
  ApifyUsage,
  Declared,
  MediaKit,
  ProfileDetail,
  ProfileRole,
  ProfileSummary,
  RemovalRequestItem,
  RemovalStatus,
  ReviewDecisionRequest,
  ReviewDecisionResult,
  ReviewItem,
  ReviewRemovalRequest,
  ReviewStatus,
  Service,
  ServiceInput,
} from '@sponcer/contracts';
import type { DomainError } from '../../../../../shared/errors';
import type { Result } from '../../../../../shared/result';

type R<T> = Promise<Result<T, DomainError>>;

export type GetProfile = (handle: string, viewerUserId: string | null) => R<ProfileDetail>;
export type UpdateDeclaredData = (
  userId: string,
  profileId: string,
  declared: Declared,
) => R<ProfileDetail>;
export type ManageServices = (
  userId: string,
  profileId: string,
  services: ServiceInput[],
) => R<Service[]>;
export type SetMediaKitVisibility = (
  userId: string,
  profileId: string,
  isPublic: boolean,
) => R<{ public: boolean }>;
export type GetMediaKit = (handle: string) => R<MediaKit>;
export type RequestProfileRemoval = (
  handle: string,
  email: string,
  reason: string | undefined,
  viewerUserId: string | null,
) => R<{ ok: true }>;

export type AdminListRemovals = (q: {
  status?: RemovalStatus;
  cursor?: string;
  limit: number;
}) => R<{ items: RemovalRequestItem[]; nextCursor: string | null }>;
export type AdminReviewRemoval = (
  adminUserId: string,
  requestId: string,
  req: ReviewRemovalRequest,
) => R<RemovalRequestItem>;

export type AdminAddProfile = (
  adminEmail: string,
  handle: string,
  role: ProfileRole,
) => R<AdminAddProfileResult>;

// ---- F9: gestión de activos (ADR-010). Siempre administradores; la autorización la aplica el borde HTTP. ----
export type AdminListProfiles = (
  q: AdminProfilesQuery,
) => R<{ items: AdminProfileRow[]; nextCursor: string | null }>;
export type AdminRefreshProfile = (adminEmail: string, profileId: string) => R<ProfileDetail>;
export type AdminRemoveProfile = (
  adminEmail: string,
  profileId: string,
  reason: string,
) => R<{ removed: number }>;
export type AdminRemoveFictitious = (adminEmail: string) => R<{ removed: number }>;
export type AdminAssignProfile = (
  adminEmail: string,
  profileId: string,
  ownerEmail: string,
) => R<ProfileSummary>;
export type AdminApifyUsage = () => R<ApifyUsage>;

// ---- F10: revisión manual de cuentas no profesionales (ADR-011) ----
export type AdminListReviews = (q: {
  status: ReviewStatus;
  cursor?: string;
  limit: number;
}) => R<{ items: ReviewItem[]; nextCursor: string | null }>;
export type AdminDecideReview = (
  adminEmail: string,
  reviewId: string,
  req: ReviewDecisionRequest,
) => R<ReviewDecisionResult>;
