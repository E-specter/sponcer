import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api } from '@sponcer/contracts';
import { fixtureProfiles } from '@sponcer/contracts/fixtures';
import {
  anonClient,
  createWorld,
  hasSupabase,
  serviceClient,
  supabaseEnv,
  uniqueTag,
  type TestUser,
} from '../../../../db/tests/support/supabase';
import { composeApp } from '../../../src/compose';
import { loadEnv } from '../../../src/config/env';
import { STATUS } from '../../support/app';

/**
 * Auditoría F10 (ADR-011) con adaptadores REALES (auth, profiles, ingestion) contra Supabase local. El token de Apify
 * es falso: si aprobar o cargar llamara al proveedor, el test fallaría. Datos propios (`zz.<tag>.*`), se limpian al final.
 */
const SETUP_TIMEOUT_MS = 90_000;
const POLL_MS = 250;
const POLL_TRIES = 40;
const USERS_PAGE = 1000;
const SNAP = fixtureProfiles[0]!.snapshot;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (check: () => Promise<boolean>, tries = POLL_TRIES): Promise<boolean> => {
  if (await check()) return true;
  if (tries <= 0) return false;
  await sleep(POLL_MS);
  return waitFor(check, tries - 1);
};
const decisionPath = (id: string) => api.adminDecideReview.path.replace(':reviewId', id);

describe.skipIf(!hasSupabase)('F10 · revisión manual (Supabase local)', () => {
  const sb = serviceClient();
  const world = createWorld(sb);
  const tag = uniqueTag();
  const handleOf = (n: string) => `zz.${tag}.${n}`;
  let app: ReturnType<typeof composeApp>['app'];
  let admin: { user: TestUser; jwt: string };
  let plain: { user: TestUser; jwt: string };

  const as = (jwt: string | null) => (jwt ? { Authorization: `Bearer ${jwt}` } : {});
  const get = (jwt: string | null, path: string) => request(app).get(path).set(as(jwt));
  const post = (jwt: string | null, path: string, body: object = {}) =>
    request(app).post(path).set(as(jwt)).send(body);
  const newActor = async () => {
    const user = await world.newUser();
    return { user, jwt: await world.signIn(user) };
  };
  const profileRows = async (handle: string) =>
    (await sb.from('profiles').select('*').eq('ig_handle', handle)).data ?? [];
  const snapshotRows = async (handle: string) =>
    (await sb.from('ig_snapshots').select('id').eq('ig_handle', handle)).data ?? [];
  const seedPersonal = async (handle: string, over: Record<string, unknown> = {}) => {
    world.trackHandle(handle);
    const payload = {
      ...SNAP,
      handle,
      isBusiness: false,
      fetchedAt: new Date().toISOString(),
      ...over,
    };
    const res = await sb
      .from('ig_snapshots')
      .insert({ ig_handle: handle, payload, source: 'mock' });
    expect(res.error).toBeNull();
  };
  const add = (handle: string, role = 'creator') =>
    post(admin.jwt, api.adminAddProfile.path, { handle, role });

  const clean = async () => {
    await sb.from('profiles').delete().like('ig_handle', `zz.${tag}.%`);
    await Promise.all(
      ['ingestion_blocklist', 'ig_snapshots', 'ingestion_reviews'].map((t) =>
        sb.from(t).delete().like('ig_handle', `zz.${tag}.%`),
      ),
    );
    const users = await sb.auth.admin.listUsers({ perPage: USERS_PAGE });
    await Promise.all(
      users.data.users
        .filter((u) => u.email?.includes(`.${tag}@`))
        .map((u) => sb.auth.admin.deleteUser(u.id)),
    );
  };

  beforeAll(async () => {
    await clean();
    admin = await newActor();
    plain = await newActor();
    const composed = composeApp(
      loadEnv({
        NODE_ENV: 'test',
        ADAPTER_AUTH: 'real',
        ADAPTER_PROFILES: 'real',
        ADAPTER_INGESTION: 'real',
        ADAPTER_CLASSIFICATION: 'real',
        APIFY_TOKEN: 'token-falso-no-se-debe-usar',
        ADMIN_EMAILS: admin.user.email,
        ...supabaseEnv(),
      }),
    );
    app = composed.app;
    await composed.backfill;
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await clean();
    await world.cleanup();
  }, SETUP_TIMEOUT_MS);

  it('401 sin sesión y 403 a un usuario autenticado no administrador, en listar y decidir', async () => {
    const id = '00000000-0000-4000-8000-000000000001';
    const res = await Promise.all([
      get(null, api.adminListReviews.path),
      get(plain.jwt, api.adminListReviews.path),
      post(plain.jwt, decisionPath(id), { decision: 'reject' }),
    ]);
    expect(res.map((r) => r.status)).toEqual([
      STATUS.UNAUTHORIZED,
      STATUS.FORBIDDEN,
      STATUS.FORBIDDEN,
    ]);
  });

  it('el cliente anon no lee ni escribe ingestion_reviews por PostgREST', async () => {
    const anon = anonClient();
    const read = await anon.from('ingestion_reviews').select('*');
    expect(read.error ? [] : read.data).toEqual([]);
    const write = await anon.from('ingestion_reviews').insert({
      ig_handle: handleOf('anon'),
      role: 'creator',
      snapshot: {},
      requested_by: 'x@audit.test',
    });
    expect(write.error).not.toBeNull();
  });

  it('pública no profesional: in_review sin ficha; repetir no duplica la pendiente (una sola fila)', async () => {
    const handle = handleOf('personal');
    await seedPersonal(handle);
    const first = await add(handle, 'creator');
    expect(first.status, JSON.stringify(first.body)).toBe(STATUS.OK);
    expect(first.body).toMatchObject({ status: 'in_review', handle });
    const again = await add(handle, 'brand');
    expect(again.body.reviewId).toBe(first.body.reviewId);
    const [rows, concurrent] = [
      (await sb.from('ingestion_reviews').select('status').eq('ig_handle', handle)).data,
      await Promise.all([add(handle), add(handle), add(handle)]),
    ];
    expect(rows).toEqual([{ status: 'pending' }]);
    expect(new Set(concurrent.map((r) => r.body.reviewId))).toEqual(new Set([first.body.reviewId]));
    expect(await profileRows(handle)).toEqual([]);
  });

  it('la privada sigue rechazada (403) y no deja revisión', async () => {
    const handle = handleOf('privada');
    await seedPersonal(handle, { isPrivate: true });
    const res = await add(handle);
    expect([res.status, res.body.error.code]).toEqual([STATUS.FORBIDDEN, 'FORBIDDEN']);
    const rows = await sb.from('ingestion_reviews').select('id').eq('ig_handle', handle);
    expect(rows.data).toEqual([]);
  });

  it('aprobar: ficha previa con el rol ELEGIDO desde el snapshot guardado (sin Apify), clasificada; 409 al repetir', async () => {
    const handle = handleOf('aprobada');
    await seedPersonal(handle);
    const { reviewId } = (await add(handle, 'creator')).body;
    // Sin snapshot en la BD: si aprobar volviera a ingerir, usaría el token falso y fallaría.
    expect((await sb.from('ig_snapshots').delete().eq('ig_handle', handle)).error).toBeNull();
    const res = await post(admin.jwt, decisionPath(reviewId), {
      decision: 'approve',
      role: 'brand',
    });
    expect(res.status, JSON.stringify(res.body)).toBe(STATUS.OK);
    expect(res.body).toMatchObject({
      review: { status: 'approved', decidedBy: admin.user.email.toLowerCase() },
      profile: { handle, role: 'brand', status: 'unclaimed' },
    });
    expect(await profileRows(handle)).toEqual([
      expect.objectContaining({ role: 'brand', status: 'unclaimed', owner_user_id: null }),
    ]);
    expect(await snapshotRows(handle)).toHaveLength(1);
    const classified = await waitFor(
      async () =>
        (
          (
            await sb
              .from('profile_classifications')
              .select('profile_id')
              .eq('profile_id', res.body.profile.id)
          ).data ?? []
        ).length === 1,
    );
    expect(classified).toBe(true);
    const twice = await post(admin.jwt, decisionPath(reviewId), { decision: 'reject' });
    expect([twice.status, twice.body.error.code]).toEqual([STATUS.CONFLICT, 'CONFLICT']);
    expect((await profileRows(handle))[0]).toMatchObject({ role: 'brand' });
  });

  it('dos aprobaciones simultáneas: una gana y la otra recibe 409; una sola ficha', async () => {
    const handle = handleOf('carrera');
    await seedPersonal(handle);
    const { reviewId } = (await add(handle)).body;
    const body = { decision: 'approve', role: 'creator' };
    const res = await Promise.all([
      post(admin.jwt, decisionPath(reviewId), body),
      post(admin.jwt, decisionPath(reviewId), body),
    ]);
    expect(res.map((r) => r.status).sort()).toEqual([STATUS.OK, STATUS.CONFLICT]);
    expect(await profileRows(handle)).toHaveLength(1);
  });

  it('rechazar: marca la revisión, no hay ficha y el handle puede volver a cargarse', async () => {
    const handle = handleOf('rechazada');
    await seedPersonal(handle);
    const { reviewId } = (await add(handle)).body;
    const res = await post(admin.jwt, decisionPath(reviewId), { decision: 'reject' });
    expect(res.body).toMatchObject({ review: { status: 'rejected' }, profile: null });
    expect(await profileRows(handle)).toEqual([]);
    const again = await add(handle);
    expect(again.body.status).toBe('in_review');
    expect(again.body.reviewId).not.toBe(reviewId);
  });

  it('la búsqueda pública (usuario normal) de una cuenta no profesional: 404 y sin revisión ni ficha', async () => {
    const handle = handleOf('publica');
    await seedPersonal(handle);
    const res = await get(plain.jwt, api.getProfile.path.replace(':handle', handle));
    expect(res.status).toBe(STATUS.NOT_FOUND);
    expect(await profileRows(handle)).toEqual([]);
    const rows = await sb.from('ingestion_reviews').select('id').eq('ig_handle', handle);
    expect(rows.data).toEqual([]);
  });

  it('listar por estado cumple el paginado y trae el snapshot solo al administrador', async () => {
    const handle = handleOf('lista');
    await seedPersonal(handle);
    const { reviewId } = (await add(handle)).body;
    const list = await get(admin.jwt, `${api.adminListReviews.path}?status=pending&limit=50`);
    expect(list.status).toBe(STATUS.OK);
    expect(list.body.items.map((i: { id: string }) => i.id)).toContain(reviewId);
    expect(list.body.items[0]).toHaveProperty('snapshot.handle');
  });

  // Defecto conocido (ver reporte, M1): el reviewId no se valida como uuid; Postgres rechaza el texto y sale un 500.
  it.fails('un reviewId que no es uuid no produce un error de servidor', async () => {
    const res = await post(admin.jwt, decisionPath('no-es-uuid'), { decision: 'reject' });
    expect(res.status).toBeLessThan(STATUS.SERVER_ERROR);
  });
});
