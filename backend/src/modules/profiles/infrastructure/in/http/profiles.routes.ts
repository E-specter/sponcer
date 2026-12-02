import { Router } from 'express';
import { api, IgHandle } from '@sponcer/contracts';
import { adminEmailOf } from '../../../../../shared/admin';
import { DomainError } from '../../../../../shared/errors';
import { err, type Result } from '../../../../../shared/result';
import { registerEndpoint } from '../../../../../shared/http/register-endpoint';
import type { AuthUser } from '../../../../../shared/http/types';
import type {
  GetMediaKit,
  GetProfile,
  SetMediaKitVisibility,
  ManageServices,
  AdminAddProfile,
  AdminApifyUsage,
  AdminDecideReview,
  AdminListReviews,
  AdminAssignProfile,
  AdminListProfiles,
  AdminListRemovals,
  AdminRefreshProfile,
  AdminRemoveFictitious,
  AdminRemoveProfile,
  AdminReviewRemoval,
  RequestProfileRemoval,
  UpdateDeclaredData,
} from '../../../application/ports/in/profile-use-cases';

export interface ProfilesUseCases {
  getProfile: GetProfile;
  updateDeclared: UpdateDeclaredData;
  putServices: ManageServices;
  getMediaKit: GetMediaKit;
  setMediaKitVisibility: SetMediaKitVisibility;
  requestRemoval: RequestProfileRemoval;
  adminListRemovals: AdminListRemovals;
  adminReviewRemoval: AdminReviewRemoval;
  adminAddProfile: AdminAddProfile;
  adminListProfiles: AdminListProfiles;
  adminRefreshProfile: AdminRefreshProfile;
  adminRemoveProfile: AdminRemoveProfile;
  adminRemoveFictitious: AdminRemoveFictitious;
  adminAssignProfile: AdminAssignProfile;
  adminApifyUsage: AdminApifyUsage;
  adminListReviews: AdminListReviews;
  adminDecideReview: AdminDecideReview;
  /** ADMIN_EMAILS ∪ admin_users. */
  isAdmin: (email: string) => Promise<boolean>;
}

const invalidHandle = () =>
  err(new DomainError('VALIDATION_ERROR', 'Handle de Instagram inválido'));

export function createProfilesRouter(uc: ProfilesUseCases): Router {
  const router = Router();
  registerEndpoint(router, api.getProfile, async ({ params, user }) => {
    const handle = IgHandle.safeParse(params.handle);
    return handle.success ? uc.getProfile(handle.data, user.userId) : invalidHandle();
  });
  registerEndpoint(router, api.updateDeclared, ({ params, body, user }) =>
    uc.updateDeclared(user.userId, params.profileId, body),
  );
  registerEndpoint(router, api.putServices, ({ params, body, user }) =>
    uc.putServices(user.userId, params.profileId, body.services),
  );
  registerEndpoint(router, api.setMediaKitVisibility, ({ params, body, user }) =>
    uc.setMediaKitVisibility(user.userId, params.profileId, body.public),
  );
  registerEndpoint(router, api.getMediaKit, async ({ params }) => {
    const handle = IgHandle.safeParse(params.handle);
    return handle.success ? uc.getMediaKit(handle.data) : invalidHandle();
  });
  registerEndpoint(router, api.requestRemoval, async ({ params, body, user }) => {
    const handle = IgHandle.safeParse(params.handle);
    return handle.success
      ? uc.requestRemoval(handle.data, body.email, body.reason, user?.userId ?? null)
      : invalidHandle();
  });
  const forbidden = () => err(new DomainError('FORBIDDEN', 'Solo administradores'));
  registerEndpoint(router, api.adminListRemovals, async ({ query, user }) =>
    (await uc.isAdmin(adminEmailOf(user))) ? uc.adminListRemovals(query) : forbidden(),
  );
  registerEndpoint(router, api.adminReviewRemoval, async ({ params, body, user }) =>
    (await uc.isAdmin(adminEmailOf(user)))
      ? uc.adminReviewRemoval(user.userId, params.requestId, body)
      : forbidden(),
  );
  registerEndpoint(router, api.adminAddProfile, async ({ body, user }) =>
    (await uc.isAdmin(adminEmailOf(user)))
      ? uc.adminAddProfile(user.email, body.handle, body.role)
      : forbidden(),
  );
  const adminOnly = async <T>(user: AuthUser, run: () => Promise<Result<T, DomainError>>) =>
    (await uc.isAdmin(adminEmailOf(user))) ? run() : forbidden();
  registerEndpoint(router, api.adminListProfiles, ({ query, user }) =>
    adminOnly(user, () => uc.adminListProfiles(query)),
  );
  registerEndpoint(router, api.adminRefreshProfile, ({ params, user }) =>
    adminOnly(user, () => uc.adminRefreshProfile(user.email, params.profileId)),
  );
  registerEndpoint(router, api.adminRemoveProfile, ({ params, body, user }) =>
    adminOnly(user, () => uc.adminRemoveProfile(user.email, params.profileId, body.reason)),
  );
  registerEndpoint(router, api.adminRemoveFictitious, ({ user }) =>
    adminOnly(user, () => uc.adminRemoveFictitious(user.email)),
  );
  registerEndpoint(router, api.adminAssignProfile, ({ params, body, user }) =>
    adminOnly(user, () => uc.adminAssignProfile(user.email, params.profileId, body.email)),
  );
  registerEndpoint(router, api.adminApifyUsage, ({ user }) =>
    adminOnly(user, () => uc.adminApifyUsage()),
  );
  registerEndpoint(router, api.adminListReviews, ({ query, user }) =>
    adminOnly(user, () => uc.adminListReviews(query)),
  );
  registerEndpoint(router, api.adminDecideReview, ({ params, body, user }) =>
    adminOnly(user, () => uc.adminDecideReview(user.email, params.reviewId, body)),
  );
  return router;
}
