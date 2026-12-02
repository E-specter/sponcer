import { describe, expect, it } from 'vitest';
import { api } from '@sponcer/contracts';
import { demoUser, fixtureProfiles } from '@sponcer/contracts/fixtures';
import { createEventBus } from '../../src/shared/events/event-bus';
import { makeAdminDecideReview } from '../../src/modules/profiles/application/use-cases/admin-reviews';
import { createProfileAssembler } from '../../src/modules/profiles/application/profile-assembler';
import { createProfilesMockAdapters } from '../../src/modules/profiles/infrastructure/out/mock/mock-adapters';
import {
  buildTestApp,
  call,
  demoBrand,
  expectError,
  expectMatchesContract,
  profilePath,
  removalPath,
  STATUS,
} from '../support/app';

/** Auditoría F10 (ADR-011): lo que la suite del dev no cubre. Adaptadores mock. */
const ENV = { ADMIN_EMAILS: demoUser.email };
const decisionPath = (id: string) => api.adminDecideReview.path.replace(':reviewId', id);
const MAX_PAGE = 50;
const POLL_MS = 20;
const POLL_TRIES = 100;
const SETTLE_MS = 60;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (check: () => Promise<boolean>, tries = POLL_TRIES): Promise<boolean> => {
  if (await check()) return true;
  if (tries <= 0) return false;
  await sleep(POLL_MS);
  return waitFor(check, tries - 1);
};

const setup = async () => {
  const t = await buildTestApp(undefined, ENV);
  const load = (handle: string, role = 'creator') =>
    call(t.app, 'post', api.adminAddProfile.path, demoUser.id, { handle, role });
  const approve = (id: string, role = 'creator') =>
    call(t.app, 'post', decisionPath(id), demoUser.id, { decision: 'approve', role });
  return { t, load, approve };
};

describe('F10 · revisión manual (auditoría)', () => {
  it('validación en el borde: decisión desconocida, aprobar sin rol, estado inválido', async () => {
    const { t } = await setup();
    const bad = await Promise.all([
      call(t.app, 'post', decisionPath('00000000-0000-4000-8000-000000000001'), demoUser.id, {
        decision: 'borrar',
      }),
      call(t.app, 'post', decisionPath('00000000-0000-4000-8000-000000000001'), demoUser.id, {
        decision: 'approve',
      }),
      call(t.app, 'post', decisionPath('00000000-0000-4000-8000-000000000001'), demoUser.id, {
        decision: 'approve',
        role: 'dios',
      }),
      call(t.app, 'get', `${api.adminListReviews.path}?status=todos`, demoUser.id),
      call(t.app, 'get', `${api.adminListReviews.path}?limit=100000`, demoUser.id),
    ]);
    bad.forEach((r) =>
      expect([r.status, r.body.error?.code]).toEqual([STATUS.BAD_REQUEST, 'VALIDATION_ERROR']),
    );
  });

  it('sin sesión: 401 en los dos endpoints', async () => {
    const { t } = await setup();
    const rs = await Promise.all([
      call(t.app, 'get', api.adminListReviews.path, null),
      call(t.app, 'post', decisionPath('00000000-0000-4000-8000-000000000001'), null, {
        decision: 'reject',
      }),
    ]);
    rs.forEach((r) => expect(r.status).toBe(STATUS.UNAUTHORIZED));
  });

  it('aprobada: aparece en el feed de una marca, se clasifica y la ficha pública responde', async () => {
    const { t, load, approve } = await setup();
    const { reviewId } = (await load('personal.feed', 'creator')).body;
    const ok = await approve(reviewId, 'creator');
    expectMatchesContract(api.adminDecideReview, ok.body);
    const inFeed = async () => {
      const feed = await call(
        t.app,
        'get',
        `${api.feed.path}?profileId=${demoBrand.id}&limit=${MAX_PAGE}`,
        demoUser.id,
      );
      return (feed.body.items as Array<{ card: { handle: string } }>).some(
        (i) => i.card.handle === 'personal.feed',
      );
    };
    expect(await waitFor(inFeed)).toBe(true);
    expect((await call(t.app, 'get', profilePath('personal.feed'), demoUser.id)).status).toBe(
      STATUS.OK,
    );
  });

  it('refresh de una ficha aprobada (no profesional) funciona y no crea otra revisión', async () => {
    const { t, load, approve } = await setup();
    const { reviewId } = (await load('personal.refresh', 'creator')).body;
    const profile = (await approve(reviewId, 'creator')).body.profile;
    const url = api.adminRefreshProfile.path.replace(':profileId', profile.id);
    const r = await call(t.app, 'post', url, demoUser.id);
    expect(r.status, JSON.stringify(r.body)).toBe(STATUS.OK);
    expectMatchesContract(api.adminRefreshProfile, r.body);
    const pending = await call(t.app, 'get', api.adminListReviews.path, demoUser.id);
    expect(pending.body.items).toEqual([]);
  });

  it('la búsqueda pública sigue exigiendo cuenta profesional: NOT_FOUND y sin revisión creada', async () => {
    const { t } = await setup();
    const r = await call(t.app, 'get', profilePath('personal.publica'), demoUser.id);
    expectError(r, STATUS.NOT_FOUND, 'NOT_FOUND');
    const pending = await call(t.app, 'get', api.adminListReviews.path, demoUser.id);
    expect(pending.body.items).toEqual([]);
  });

  it('aprobar un handle que ya tiene ficha da 409 y la revisión sigue pendiente (se puede rechazar)', async () => {
    const { t, load } = await setup();
    const { reviewId } = (await load('personal.dup', 'creator')).body;
    const other = fixtureProfiles.find((p) => p.status === 'unclaimed')!;
    // La ficha existe por otra vía antes de decidir: se simula cargando el handle de un fixture ya existente.
    const dup = await call(t.app, 'post', api.adminAddProfile.path, demoUser.id, {
      handle: other.snapshot.handle,
      role: other.role,
    });
    expectError(dup, STATUS.CONFLICT, 'CONFLICT');
    const reject = await call(t.app, 'post', decisionPath(reviewId), demoUser.id, {
      decision: 'reject',
    });
    expect(reject.body.review.status).toBe('rejected');
  });

  it('motivos del rechazo en la carga masiva: details.reason real (private, blocked)', async () => {
    const { t, load } = await setup();
    const priv = await load('privada.motivo');
    expectError(priv, STATUS.FORBIDDEN, 'FORBIDDEN');
    expect(priv.body.error.details).toEqual({ reason: 'private' });
    // Exclusión ARCO aplicada a un handle sin ficha: el alta siguiente debe decir 'blocked'.
    const handle = 'cuenta.excluida';
    await call(t.app, 'post', removalPath(handle), null, { email: 'titular@correo.pe' });
    const list = await call(t.app, 'get', `${api.adminListRemovals.path}?limit=50`, demoUser.id);
    const req = list.body.items.find((x: { igHandle: string }) => x.igHandle === handle);
    await call(
      t.app,
      'post',
      api.adminReviewRemoval.path.replace(':requestId', req.id),
      demoUser.id,
      { decision: 'apply' },
    );
    await sleep(SETTLE_MS);
    const blocked = await load(handle);
    expect(blocked.body.error.details).toEqual({ reason: 'blocked' });
  });

  // Defecto conocido (ver reporte, A1): una exclusión ARCO aplicada mientras la cuenta está en revisión no purga la
  // revisión (con su snapshot) y el admin aún puede aprobarla. `it.fails` pasa a verde cuando se corrija.
  it.fails(
    'ARCO aplicada sobre un handle en revisión: ya no se puede aprobar (409/403)',
    async () => {
      const { t, load, approve } = await setup();
      const handle = 'personal.arco';
      const { reviewId } = (await load(handle, 'creator')).body;
      await call(t.app, 'post', removalPath(handle), null, { email: 'titular@correo.pe' });
      const list = await call(t.app, 'get', `${api.adminListRemovals.path}?limit=50`, demoUser.id);
      const req = list.body.items.find((x: { igHandle: string }) => x.igHandle === handle);
      await call(
        t.app,
        'post',
        api.adminReviewRemoval.path.replace(':requestId', req.id),
        demoUser.id,
        { decision: 'apply' },
      );
      await sleep(SETTLE_MS);
      const res = await approve(reviewId, 'creator');
      expect([STATUS.CONFLICT, STATUS.FORBIDDEN]).toContain(res.status);
    },
  );

  // Defecto conocido (A2): la decisión se reserva antes de crear la ficha; si storeSnapshot falla, la revisión queda
  // `approved` sin ficha y no se puede reintentar (409).
  it.fails(
    'si falla la creación de la ficha, la revisión sigue pendiente (reintentable)',
    async () => {
      const a = createProfilesMockAdapters();
      const snapshot = {
        ...fixtureProfiles[0]!.snapshot,
        handle: 'cuenta.falla',
        isBusiness: false,
      };
      const review = await a.reviews.addPending({
        handle: 'cuenta.falla',
        role: 'creator',
        snapshot,
        requestedBy: 'a@x.pe',
        createdAt: new Date(0),
      });
      const decide = makeAdminDecideReview({
        reviews: a.reviews,
        profiles: a.profiles,
        writer: a.profiles,
        ingester: {
          ingest: async () => {
            throw new Error('no aplica');
          },
          storeSnapshot: async () => {
            throw new Error('Storage caído');
          },
        },
        assembler: createProfileAssembler({
          snapshots: { getByHandle: async () => snapshot },
          classifications: a.classifications,
          services: a.services,
          now: () => new Date(0),
        }),
        bus: createEventBus(),
        now: () => new Date(1),
      });
      await decide('adm@x.pe', review.id, { decision: 'approve', role: 'creator' }).catch(
        () => null,
      );
      expect((await a.reviews.findById(review.id))?.status).toBe('pending');
    },
  );
});
