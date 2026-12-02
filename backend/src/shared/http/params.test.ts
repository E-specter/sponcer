import { describe, expect, it } from 'vitest';
import { api } from '@sponcer/contracts';
import { demoUser } from '@sponcer/contracts/fixtures';
import { buildTestApp, call } from '../../../tests/support/app';

describe('registerEndpoint · params', () => {
  it('un :reviewId o :profileId que no es uuid da 400 VALIDATION_ERROR', async () => {
    const t = await buildTestApp(undefined, { ADMIN_EMAILS: demoUser.email });
    const rs = await Promise.all([
      call(t.app, 'post', api.adminDecideReview.path.replace(':reviewId', 'x'), demoUser.id, {
        decision: 'reject',
      }),
      call(t.app, 'post', api.adminRefreshProfile.path.replace(':profileId', 'x'), demoUser.id),
    ]);
    rs.forEach((r) => expect([r.status, r.body.error.code]).toEqual([400, 'VALIDATION_ERROR']));
  });
});
