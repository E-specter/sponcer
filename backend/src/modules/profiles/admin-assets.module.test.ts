import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ProfileDetail, type IgProfileSnapshot } from '@sponcer/contracts';
import { demoInfluencer, demoUser, fixtureProfiles } from '@sponcer/contracts/fixtures';
import { createApp } from '../../app';
import { loadEnv } from '../../config/env';
import { ok } from '../../shared/result';
import { createEventBus } from '../../shared/events/event-bus';
import { createAuthModule } from '../auth';
import { createProfilesModule } from './profiles.module';

const OK = 200;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const PAGE = 2;
const USAGE = { ingestionsThisMonth: 3, usageUsd: 1.2, limitUsd: 5 };
const CONFLICT = 409;
const ADMIN = { Authorization: `Bearer mock:${demoUser.id}` };
const NOT_ADMIN = { Authorization: `Bearer mock:${demoInfluencer.id}` };
const idOf = (handle: string) => fixtureProfiles.find((p) => p.snapshot.handle === handle)!.id;
const NO_OWNER = idOf('mateo.deportes.demo');
const OWNED = idOf('sofi.moda.demo');

function setup(review?: IgProfileSnapshot) {
  const bus = createEventBus();
  const ingested: Array<{ handle: string; force?: boolean }> = [];
  const purged: string[] = [];
  const stored: IgProfileSnapshot[] = [];
  const events: string[] = [];
  bus.subscribe('ProfileIngested', (e) => void events.push(e.igHandle));
  const profiles = createProfilesModule({
    adapter: 'mock',
    bus,
    isAdmin: async (email) => email === demoUser.email,
    ingester: {
      ingest: async (handle, opts) => {
        ingested.push({ handle, force: opts?.force });
        return ok({ snapshotId: 's', ...(review ? { review } : {}) });
      },
      storeSnapshot: async (s) => {
        stored.push(s);
        return { snapshotId: 'stored' };
      },
    },
    purgeHandle: async (h) => void purged.push(h),
    apifyUsage: async () => USAGE,
  });
  const auth = createAuthModule({ adapter: 'mock', bus, profiles: profiles.api });
  const app = createApp({
    env: loadEnv({}),
    authMiddleware: auth.middleware,
    routers: [profiles.router],
  });
  return { app, ingested, purged, stored, events };
}

describe('admin: gestión de activos (F9)', () => {
  it('403 para quien no es administrador, en todos los endpoints', async () => {
    const { app } = setup();
    const calls = [
      request(app).get('/api/v1/admin/profiles'),
      request(app).post(`/api/v1/admin/profiles/${OWNED}/refresh`),
      request(app).post(`/api/v1/admin/profiles/${OWNED}/remove`).send({ reason: 'pedido' }),
      request(app).post('/api/v1/admin/profiles/remove-fictitious'),
      request(app).post(`/api/v1/admin/profiles/${NO_OWNER}/assign`).send({ email: 'a@b.pe' }),
      request(app).get('/api/v1/admin/apify-usage'),
    ];
    const statuses = await Promise.all(calls.map((c) => c.set(NOT_ADMIN).then((r) => r.status)));
    expect(statuses).toEqual(statuses.map(() => FORBIDDEN));
  });

  it('lista con filtros y paginación; todo fixture es ficticio', async () => {
    const { app } = setup();
    const page = await request(app).get('/api/v1/admin/profiles').query({ limit: PAGE }).set(ADMIN);
    expect(page.status).toBe(OK);
    expect(page.body.items).toHaveLength(PAGE);
    expect(page.body.nextCursor).not.toBeNull();
    const real = await request(app)
      .get('/api/v1/admin/profiles')
      .query({ source: 'real' })
      .set(ADMIN);
    expect(real.body.items).toEqual([]);
    const owned = await request(app)
      .get('/api/v1/admin/profiles')
      .query({ q: 'sofi', owned: 'true' })
      .set(ADMIN);
    expect(owned.body.items).toHaveLength(1);
    expect(owned.body.items[0]).toMatchObject({
      source: 'ficticio',
      ownerEmail: demoInfluencer.email,
    });
  });

  it('assign: rol según la cuenta, simulatedClaim; 409 con dueño; 404 sin cuenta', async () => {
    const { app } = setup();
    const url = (id: string) => `/api/v1/admin/profiles/${id}/assign`;
    expect(
      (await request(app).post(url(OWNED)).send({ email: demoUser.email }).set(ADMIN)).status,
    ).toBe(CONFLICT);
    expect(
      (await request(app).post(url(NO_OWNER)).send({ email: 'nadie@boostup.local' }).set(ADMIN))
        .status,
    ).toBe(NOT_FOUND);
    const done = await request(app).post(url(NO_OWNER)).send({ email: demoUser.email }).set(ADMIN);
    expect(done.status).toBe(OK);
    expect(done.body).toMatchObject({ role: 'brand', status: 'verified' });
    const row = await request(app).get('/api/v1/admin/profiles').query({ q: 'mateo' }).set(ADMIN);
    expect(row.body.items[0]).toMatchObject({ simulatedClaim: true, ownerEmail: demoUser.email });
    expect(
      (await request(app).post(url(NO_OWNER)).send({ email: demoUser.email }).set(ADMIN)).status,
    ).toBe(CONFLICT);
  });

  it('refresh acepta una pública no profesional: guarda el snapshot y reclasifica', async () => {
    const snap = fixtureProfiles.find((p) => p.id === OWNED)!.snapshot;
    const { app, stored, events } = setup({ ...snap, isBusiness: false });
    const r = await request(app).post(`/api/v1/admin/profiles/${OWNED}/refresh`).set(ADMIN);
    expect(r.status).toBe(OK);
    expect(stored).toHaveLength(1);
    expect(events).toEqual([snap.handle]);
  });

  it('refresh fuerza la reingesta; remove-fictitious devuelve el conteo y no bloquea handles', async () => {
    const { app, ingested, purged } = setup();
    const refreshed = await request(app).post(`/api/v1/admin/profiles/${OWNED}/refresh`).set(ADMIN);
    expect(refreshed.status).toBe(OK);
    expect(ProfileDetail.safeParse(refreshed.body).success).toBe(true);
    expect(refreshed.body.recentPosts.length).toBeGreaterThan(0);
    expect(ingested).toEqual([{ handle: 'sofi.moda.demo', force: true }]);

    const expected = fixtureProfiles.filter((p) => p.status !== 'removed').length;
    const res = await request(app).post('/api/v1/admin/profiles/remove-fictitious').set(ADMIN);
    expect(res.body).toEqual({ removed: expected });
    expect(purged).toHaveLength(expected);
    const after = await request(app).get('/api/v1/admin/profiles').set(ADMIN);
    expect(after.body.items).toEqual([]);
  });

  it('remove retira la ficha como ARCO; uso de Apify; ficha ajena inexistente = 404', async () => {
    const { app } = setup();
    const removed = await request(app)
      .post(`/api/v1/admin/profiles/${OWNED}/remove`)
      .send({ reason: 'pedido del titular' })
      .set(ADMIN);
    expect(removed.body).toEqual({ removed: 1 });
    const again = await request(app)
      .post(`/api/v1/admin/profiles/${OWNED}/remove`)
      .send({ reason: 'pedido del titular' })
      .set(ADMIN);
    expect(again.status).toBe(CONFLICT);
    const usage = await request(app).get('/api/v1/admin/apify-usage').set(ADMIN);
    expect(usage.body).toMatchObject(USAGE);
    const missing = await request(app)
      .post('/api/v1/admin/profiles/00000000-0000-4000-8000-000000000000/refresh')
      .set(ADMIN);
    expect(missing.status).toBe(NOT_FOUND);
  });
});
