import { describe, expect, it } from 'vitest';
import { api } from '@sponcer/contracts';
import { demoUser } from '@sponcer/contracts/fixtures';
import {
  buildTestApp,
  call,
  expectError,
  expectMatchesContract,
  OTHER_USER,
  STATUS,
} from '../support/app';

/** Revisión manual de cuentas públicas no profesionales (ADR-011) con adaptadores mock. */
const ENV = { ADMIN_EMAILS: demoUser.email };
const decisionPath = (id: string) => api.adminDecideReview.path.replace(':reviewId', id);

const setup = async () => {
  const t = await buildTestApp(undefined, ENV);
  const load = (handle: string, role = 'brand') =>
    call(t.app, 'post', api.adminAddProfile.path, demoUser.id, { handle, role });
  return { t, load };
};

describe('admin · revisión manual', () => {
  it('los endpoints devuelven 403 a un no administrador', async () => {
    const { t } = await setup();
    const id = '00000000-0000-4000-8000-000000000001';
    const rs = await Promise.all([
      call(t.app, 'get', api.adminListReviews.path, OTHER_USER.id),
      call(t.app, 'post', decisionPath(id), OTHER_USER.id, { decision: 'reject' }),
    ]);
    rs.forEach((r) => expectError(r, STATUS.FORBIDDEN, 'FORBIDDEN'));
  });

  it('no profesional pública: in_review (idempotente por handle); privada sigue como error', async () => {
    const { t, load } = await setup();
    const first = await load('personal.uno');
    expect(first.status, JSON.stringify(first.body)).toBe(STATUS.OK);
    expectMatchesContract(api.adminAddProfile, first.body);
    expect(first.body).toMatchObject({ status: 'in_review', handle: 'personal.uno' });
    const again = await load('personal.uno', 'creator');
    expect(again.body.reviewId).toBe(first.body.reviewId);
    expectError(await load('privada.uno'), STATUS.FORBIDDEN, 'FORBIDDEN');

    const list = await call(t.app, 'get', api.adminListReviews.path, demoUser.id);
    expectMatchesContract(api.adminListReviews, list.body);
    expect(list.body.items.map((i: { id: string }) => i.id)).toEqual([first.body.reviewId]);
  });

  it('aprobar crea la ficha previa con el rol elegido; decidir otra vez da 409', async () => {
    const { t, load } = await setup();
    const { reviewId } = (await load('personal.dos')).body;
    const ok = await call(t.app, 'post', decisionPath(reviewId), demoUser.id, {
      decision: 'approve',
      role: 'creator',
    });
    expect(ok.status, JSON.stringify(ok.body)).toBe(STATUS.OK);
    expectMatchesContract(api.adminDecideReview, ok.body);
    expect(ok.body).toMatchObject({
      review: { status: 'approved', decidedBy: demoUser.email },
      profile: { handle: 'personal.dos', role: 'creator' },
    });
    const profile = await call(t.app, 'get', `/api/v1/profiles/personal.dos`, demoUser.id);
    expect(profile.body).toMatchObject({ role: 'creator', status: 'unclaimed' });
    const twice = await call(t.app, 'post', decisionPath(reviewId), demoUser.id, {
      decision: 'reject',
    });
    expectError(twice, STATUS.CONFLICT, 'CONFLICT');
    const approved = await call(
      t.app,
      'get',
      `${api.adminListReviews.path}?status=approved`,
      demoUser.id,
    );
    expect(approved.body.items).toHaveLength(1);
  });

  it('rechazar solo marca: no hay ficha y el handle puede volver a cargarse', async () => {
    const { t, load } = await setup();
    const { reviewId } = (await load('personal.tres')).body;
    const r = await call(t.app, 'post', decisionPath(reviewId), demoUser.id, {
      decision: 'reject',
    });
    expect(r.body).toMatchObject({ review: { status: 'rejected' }, profile: null });
    expect((await load('personal.tres')).body.status).toBe('in_review');
    const unknown = await call(
      t.app,
      'post',
      decisionPath('00000000-0000-4000-8000-000000000009'),
      demoUser.id,
      { decision: 'reject' },
    );
    expectError(unknown, STATUS.NOT_FOUND, 'NOT_FOUND');
  });
});
