import type { z } from 'zod';
import type {
  AdminAddProfileRequest,
  AdminProfilesQuery,
  RemovalStatus,
  ReviewDecisionRequest,
  ReviewStatus,
  ReviewRemovalRequest,
} from '@sponcer/contracts';
import { callBff } from '../../../lib/api/bff';

export const listRemovals = (status: RemovalStatus | undefined, cursor?: string) =>
  callBff('adminListRemovals', { query: { status, cursor } });

export const reviewRemoval = (requestId: string, body: ReviewRemovalRequest) =>
  callBff('adminReviewRemoval', { params: { requestId }, body });

export const addProfile = (body: AdminAddProfileRequest) => callBff('adminAddProfile', { body });

/** `owned` viaja como texto ("true"/"false"), igual que en la URL del backend. */
export const listProfiles = (query: z.input<typeof AdminProfilesQuery>) =>
  callBff('adminListProfiles', { query });

export const refreshProfile = (profileId: string) =>
  callBff('adminRefreshProfile', { params: { profileId } });

export const removeProfile = (profileId: string, reason: string) =>
  callBff('adminRemoveProfile', { params: { profileId }, body: { reason } });

export const removeFictitious = () => callBff('adminRemoveFictitious');

export const assignProfile = (profileId: string, email: string) =>
  callBff('adminAssignProfile', { params: { profileId }, body: { email } });

export const apifyUsage = () => callBff('adminApifyUsage');

export const inviteUser = (email: string) => callBff('adminInviteUser', { body: { email } });

export const listAdmins = () => callBff('adminListAdmins');

export const grantAdmin = (email: string) => callBff('adminGrantAdmin', { body: { email } });

export const revokeAdmin = (email: string) => callBff('adminRevokeAdmin', { body: { email } });

export const listReviews = (status: ReviewStatus, cursor?: string) =>
  callBff('adminListReviews', { query: { status, cursor } });

export const decideReview = (reviewId: string, body: ReviewDecisionRequest) =>
  callBff('adminDecideReview', { params: { reviewId }, body });
