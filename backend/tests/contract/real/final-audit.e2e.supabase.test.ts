import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  api,
  CampaignMetricsSummary,
  FeedItem,
  MediaKit,
  Notification,
  VisibilitySummary,
} from '@sponcer/contracts';
import { fixtureProfiles } from '@sponcer/contracts/fixtures';
import {
  anonClient,
  createWorld,
  hasSupabase,
  serviceClient,
  supabaseEnv,
  type TestUser,
} from '../../../../db/tests/support/supabase';
import { composeApp } from '../../../src/compose';
import { loadEnv } from '../../../src/config/env';
import { STATUS } from '../../support/app';

/**
 * Auditoría final (complementos de la presentación): métricas de campañas, sugeridos, media kit público y avisos
 * de visibilidad, con TODOS los adaptadores reales contra Supabase local y HTTP real (supertest, JWT reales).
 * Las comprobaciones sobre los datos de demo son de solo lectura; lo que escribe usa usuarios y perfiles `zz.`
 * propios que se borran al terminar.
 */
const SETUP_TIMEOUT_MS = 90_000;
const POLL_MS = 150;
const POLL_TRIES = 40;
const SETTLE_MS = 1_500;
const BURST = 8;
const MEDIA_KIT_LIMIT = 60;
const MAX_SUGGESTIONS = 20;

const envFile = resolve(import.meta.dirname, '..', '..', '..', '.env');
const demoPassword =
  process.env.DEMO_PASSWORD ||
  (existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')).DEMO_PASSWORD : undefined);

const idOf = (handle: string) => fixtureProfiles.find((p) => p.snapshot.handle === handle)!.id;
const ANDINA = idOf('andina.snacks.demo');
const RUMBO = idOf('rumbo.viajes.demo');
const SOFI = idOf('sofi.moda.demo');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async <T>(read: () => Promise<T>, done: (v: T) => boolean): Promise<T> => {
  let v = await read();
  for (let i = 0; i < POLL_TRIES && !done(v); i++) {
    await sleep(POLL_MS);
    v = await read();
  }
  return v;
};

describe.skipIf(!hasSupabase)('Auditoría final · complementos (Supabase local)', () => {
  const sb = serviceClient();
  const world = createWorld(sb);
  let app: ReturnType<typeof composeApp>['app'];

  type Actor = { user: TestUser; jwt: string };
  const hdr = (a: { jwt: string } | null) => (a ? { Authorization: `Bearer ${a.jwt}` } : {});
  const get = (a: { jwt: string } | null, path: string) => request(app).get(path).set(hdr(a));
  const post = (a: { jwt: string } | null, path: string, body: object = {}) =>
    request(app).post(path).set(hdr(a)).send(body);
  const newActor = async (): Promise<Actor> => {
    const user = await world.newUser();
    return { user, jwt: await world.signIn(user) };
  };
  const demoLogin = async (email: string) => {
    const res = await anonClient().auth.signInWithPassword({
      email,
      password: demoPassword ?? '',
    });
    if (res.error || !res.data.session)
      throw new Error(`login demo ${email}: ${res.error?.message}`);
    return { jwt: res.data.session.access_token };
  };

  let company: { jwt: string };
  let influencer: { jwt: string };

  beforeAll(async () => {
    const composed = composeApp(
      loadEnv({
        NODE_ENV: 'test',
        ADAPTER_AUTH: 'real',
        ADAPTER_PROFILES: 'real',
        ADAPTER_INGESTION: 'mock',
        ADAPTER_CLASSIFICATION: 'real',
        ADAPTER_MATCHING: 'real',
        ADAPTER_QUOTES: 'real',
        ADAPTER_NOTIFICATIONS: 'real',
        ADAPTER_CHAT: 'real',
        ...supabaseEnv(),
      }),
    );
    app = composed.app;
    await composed.backfill;
    [company, influencer] = await Promise.all([
      demoLogin('demo@sponcer.local'),
      demoLogin('demo-influencer@sponcer.local'),
    ]);
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await world.cleanup();
  }, SETUP_TIMEOUT_MS);

  // ---------------------------------------------------------------------------------------------------------
  describe('campaignMetrics (seed de demo)', () => {
    const url = (profileId: string) => `${api.campaignMetrics.path}?profileId=${profileId}`;

    it('Verano 2027 de Andina: valores exactos del seed y esquema válido', async () => {
      const res = await get(company, url(ANDINA));
      expect(res.status).toBe(STATUS.OK);
      const m = CampaignMetricsSummary.parse(res.body);
      const verano = m.campaigns.find((c) => c.campaign.name === 'Verano 2027')!;
      expect(verano).toMatchObject({
        budgetPen: 15_000,
        quotes: 5,
        committedPen: 699 + 1250, // completada + aceptada
        creatorsQuoted: 5,
        estimatedReach: 36_104 + 32_087, // seguidores de camila y valeria (aceptada/completada)
        byStatus: { completed: 1, accepted: 1, rejected: 1, negotiating: 1, sent: 1 },
      });
      expect(verano.acceptanceRate).toBeCloseTo(2 / 3, 10); // 2 ganadas de 3 decididas
      expect(m.totals).toMatchObject({
        campaigns: 1,
        budgetPen: 15_000,
        quotes: 5,
        committedPen: 1_949,
        creatorsQuoted: 5,
        estimatedReach: 68_191,
      });
    });

    it('General de Rumbo: sin decididas la tasa es null y no hay alcance ni monto', async () => {
      const m = CampaignMetricsSummary.parse((await get(company, url(RUMBO))).body);
      expect(m.campaigns).toHaveLength(1);
      expect(m.campaigns[0]).toMatchObject({
        budgetPen: null,
        quotes: 1,
        committedPen: 0,
        acceptanceRate: null,
        creatorsQuoted: 1,
        estimatedReach: 0,
      });
      expect(m.totals).toMatchObject({ campaigns: 1, budgetPen: 0, acceptanceRate: null });
    });

    it('solo la marca dueña: 403 al influencer, a un perfil ajeno y a un perfil creator; 401 sin sesión', async () => {
      expect((await get(influencer, url(ANDINA))).status).toBe(STATUS.FORBIDDEN);
      const other = await newActor();
      expect((await get(other, url(ANDINA))).status).toBe(STATUS.FORBIDDEN);
      expect((await get(influencer, url(SOFI))).status).toBe(STATUS.FORBIDDEN); // propio pero creator
      expect((await get(null, url(ANDINA))).status).toBe(STATUS.UNAUTHORIZED);
      expect((await get(company, '/api/v1/campaign-metrics?profileId=no-es-uuid')).status).toBe(
        STATUS.BAD_REQUEST,
      );
    });

    it('la respuesta no trae correos ni documentos', async () => {
      const text = JSON.stringify((await get(company, url(ANDINA))).body);
      expect(text).not.toMatch(/@sponcer\.local|document|ruc|ownerUserId|userId/i);
    });
  });

  // ---------------------------------------------------------------------------------------------------------
  describe('campaignSuggestions (seed de demo)', () => {
    const campaignId = async () => {
      const list = await get(company, `${api.listCampaigns.path}?profileId=${ANDINA}`);
      return (list.body.items as Array<{ id: string; name: string }>).find(
        (c) => c.name === 'Verano 2027',
      )!.id;
    };
    const suggest = (id: string, who: { jwt: string } | null, profileId = ANDINA, extra = '') =>
      get(who, `/api/v1/campaigns/${id}/suggestions?profileId=${profileId}${extra}`);

    it('excluye a los creadores con cotización abierta y prioriza nichos/ciudades objetivo', async () => {
      const id = await campaignId();
      const res = await suggest(id, company, ANDINA, '&limit=20');
      expect(res.status).toBe(STATUS.OK);
      const items = FeedItem.array().parse(res.body);
      expect(items.length).toBeGreaterThan(0);
      expect(items.length).toBeLessThanOrEqual(MAX_SUGGESTIONS);
      const handles = items.map((i) => i.card.handle);
      // abiertas en el seed: lucia (sent), alessandra (negotiating), valeria (accepted)
      for (const open of [
        'lucia.tecnologia.demo',
        'alessandra.emprendimiento.demo',
        'valeria.fitness.demo',
      ])
        expect(handles).not.toContain(open);
      expect(new Set(handles).size).toBe(handles.length);
      // objetivos del seed: gastronomia, fitness; ciudades lima, arequipa. Los que aciertan van antes.
      const hits = (i: FeedItem) =>
        Number(i.card.niches.some((n) => ['gastronomia', 'fitness'].includes(n))) +
        Number(!!i.card.city && ['lima', 'arequipa'].includes(i.card.city));
      const scores = items.map(hits);
      expect(scores).toEqual([...scores].sort((a, b) => b - a));
      expect(scores[0]).toBeGreaterThan(0);
    });

    it('respeta el límite y rechaza límites fuera de rango', async () => {
      const id = await campaignId();
      expect(
        FeedItem.array().parse((await suggest(id, company, ANDINA, '&limit=3')).body),
      ).toHaveLength(3);
      expect((await suggest(id, company, ANDINA, '&limit=0')).status).toBe(STATUS.BAD_REQUEST);
      expect((await suggest(id, company, ANDINA, '&limit=21')).status).toBe(STATUS.BAD_REQUEST);
    });

    it('403 al influencer, a otra empresa y a una marca propia que no es la dueña; 404/400/401 en los bordes', async () => {
      const id = await campaignId();
      expect((await suggest(id, influencer)).status).toBe(STATUS.FORBIDDEN);
      const stranger = await newActor();
      expect((await suggest(id, stranger)).status).toBe(STATUS.FORBIDDEN);
      expect((await suggest(id, company, RUMBO)).status).toBe(STATUS.FORBIDDEN); // mi marca, campaña de otra
      expect((await suggest(id, null)).status).toBe(STATUS.UNAUTHORIZED);
      expect((await suggest('00000000-0000-4000-8000-000000000000', company)).status).toBe(
        STATUS.NOT_FOUND,
      );
      expect((await get(company, `/api/v1/campaigns/${id}/suggestions`)).status).toBe(
        STATUS.BAD_REQUEST,
      );
    });
  });

  // ---------------------------------------------------------------------------------------------------------
  describe('media kit', () => {
    const kitUrl = (handle: string) => api.getMediaKit.path.replace(':handle', handle);
    const kitToggle = (profileId: string) =>
      api.setMediaKitVisibility.path.replace(':profileId', profileId);

    it('el de @sofi (seed) es público sin sesión, cumple el esquema y no filtra datos privados', async () => {
      const res = await get(null, kitUrl('sofi.moda.demo'));
      expect(res.status).toBe(STATUS.OK);
      const kit = MediaKit.parse(res.body);
      expect(kit.card.handle).toBe('sofi.moda.demo');
      expect(kit.services.length).toBeGreaterThan(0);
      const text = JSON.stringify(res.body);
      expect(text).not.toMatch(
        /@sponcer\.local|ownerUserId|owner_user_id|userId|email|correo|document/i,
      );
      expect(Object.keys(res.body).sort()).toEqual(['card', 'ingested', 'services', 'updatedAt']);
      expect(Object.keys(res.body.ingested).sort()).toEqual([
        'externalUrl',
        'fetchedAt',
        'followers',
        'isVerified',
        'postsCount',
      ]);
    });

    it('404 para un creador no publicado, una marca, un handle inexistente; 400 para un handle inválido', async () => {
      expect((await get(null, kitUrl('valeria.fitness.demo'))).status).toBe(STATUS.NOT_FOUND);
      expect((await get(null, kitUrl('andina.snacks.demo'))).status).toBe(STATUS.NOT_FOUND);
      expect((await get(null, kitUrl('no.existe.zz'))).status).toBe(STATUS.NOT_FOUND);
      expect((await get(null, kitUrl('con espacios!'))).status).toBe(STATUS.BAD_REQUEST);
      // el 404 es idéntico exista o no el handle: no revela qué fichas existen
      const a = (await get(null, kitUrl('valeria.fitness.demo'))).body.error.message;
      const b = (await get(null, kitUrl('no.existe.zz'))).body.error.message;
      expect(a).toBe(b);
    });

    it('solo el dueño creator publica; publicar, ocultar y retirar (ARCO) cambian lo visible', async () => {
      const owner = await newActor();
      const creator = await world.newProfile('creator', owner.user.id);
      world.trackHandle(creator.handle);
      await sb.from('ig_snapshots').insert({
        ig_handle: creator.handle,
        payload: {
          ...fixtureProfiles[0]!.snapshot,
          handle: creator.handle,
          biography: 'Bio pública',
        },
        source: 'mock',
      });
      await sb
        .from('profiles')
        .update({
          declared: { role: 'creator', niches: ['moda'], city: 'lima', accountType: 'unknown' },
        })
        .eq('id', creator.id);
      const brandOwner = await newActor();
      const brand = await world.newProfile('brand', brandOwner.user.id);

      // por defecto oculto
      expect((await get(null, kitUrl(creator.handle))).status).toBe(STATUS.NOT_FOUND);
      // ni un tercero, ni anónimo, ni una marca, ni el influencer de seed publican fichas ajenas
      expect((await post(null, kitToggle(creator.id), { public: true })).status).toBe(
        STATUS.UNAUTHORIZED,
      );
      expect((await post(brandOwner, kitToggle(creator.id), { public: true })).status).toBe(
        STATUS.FORBIDDEN,
      );
      expect((await post(influencer, kitToggle(creator.id), { public: true })).status).toBe(
        STATUS.FORBIDDEN,
      );
      expect((await post(brandOwner, kitToggle(brand.id), { public: true })).status).toBe(
        STATUS.BAD_REQUEST,
      );
      expect((await post(owner, kitToggle(creator.id), { public: 'si' })).status).toBe(
        STATUS.BAD_REQUEST,
      );
      expect((await get(null, kitUrl(creator.handle))).status).toBe(STATUS.NOT_FOUND);

      // el dueño publica
      const on = await post(owner, kitToggle(creator.id), { public: true });
      expect(on.status).toBe(STATUS.OK);
      expect(on.body).toEqual({ public: true });
      const kit = await get(null, kitUrl(creator.handle));
      expect(kit.status).toBe(STATUS.OK);
      expect(MediaKit.parse(kit.body).card).toMatchObject({ handle: creator.handle, city: 'lima' });
      expect(JSON.stringify(kit.body)).not.toContain(owner.user.email);
      // el dueño lo ve en su ficha; un tercero ve el booleano pero no es dueño
      const mine = await get(owner, `/api/v1/profiles/${creator.handle}`);
      expect(mine.body.mediaKitPublic).toBe(true);
      // handle en mayúsculas o con @ resuelve al mismo
      expect((await get(null, kitUrl(creator.handle.toUpperCase()))).status).toBe(STATUS.OK);

      // lo oculta
      expect((await post(owner, kitToggle(creator.id), { public: false })).body).toEqual({
        public: false,
      });
      expect((await get(null, kitUrl(creator.handle))).status).toBe(STATUS.NOT_FOUND);

      // se vuelve a publicar y el titular pide la exclusión (ARCO): 404 al instante y nadie lo reactiva
      await post(owner, kitToggle(creator.id), { public: true });
      expect((await get(null, kitUrl(creator.handle))).status).toBe(STATUS.OK);
      const removal = await post(owner, `/api/v1/profiles/${creator.handle}/removal-requests`, {
        email: owner.user.email,
      });
      expect(removal.status).toBe(STATUS.OK);
      expect((await get(null, kitUrl(creator.handle))).status).toBe(STATUS.NOT_FOUND);
      expect((await post(owner, kitToggle(creator.id), { public: true })).status).toBe(
        STATUS.NOT_FOUND,
      );
      expect((await get(null, kitUrl(creator.handle))).status).toBe(STATUS.NOT_FOUND);
    });

    it('un perfil retirado por SQL (exclusión manual de Eduard) tampoco se sirve', async () => {
      const owner = await newActor();
      const creator = await world.newProfile('creator', owner.user.id);
      await post(owner, kitToggle(creator.id), { public: true });
      expect((await get(null, kitUrl(creator.handle))).status).toBe(STATUS.OK);
      await sb.from('profiles').update({ status: 'removed' }).eq('id', creator.id);
      expect((await get(null, kitUrl(creator.handle))).status).toBe(STATUS.NOT_FOUND);
    });

    it(
      'límite por IP del endpoint público: 429 al pasar de 60 por minuto, sin afectar a otra IP',
      async () => {
        // La app de este archivo es nueva: contadores propios. XFF se respeta porque el origen es loopback.
        const ip = (n: number) => ({ 'X-Forwarded-For': `203.0.113.${n}` });
        const hit = (n: number) => request(app).get(kitUrl('sofi.moda.demo')).set(ip(n));
        for (let i = 0; i < MEDIA_KIT_LIMIT; i++) expect((await hit(1)).status).toBe(STATUS.OK);
        const over = await hit(1);
        expect(over.status).toBe(STATUS.TOO_MANY);
        expect(over.body.error.code).toBe('RATE_LIMITED');
        expect((await hit(2)).status).toBe(STATUS.OK);
      },
      SETUP_TIMEOUT_MS,
    );
  });

  // ---------------------------------------------------------------------------------------------------------
  describe('avisos de visibilidad (interest_received / profile_viewed)', () => {
    async function world2() {
      const brandOwner = await newActor();
      const creatorOwner = await newActor();
      const third = await newActor();
      const brand = await world.newProfile('brand', brandOwner.user.id);
      const creator = await world.newProfile('creator', creatorOwner.user.id);
      const sameRole = await world.newProfile('creator', third.user.id);
      return { brandOwner, creatorOwner, third, brand, creator, sameRole };
    }
    const notifs = async (a: { jwt: string }) =>
      (await get(a, api.notifications.path)).body.items as Array<{
        id: string;
        kind: string;
        payload: Record<string, string>;
      }>;
    const ofKind = (list: Awaited<ReturnType<typeof notifs>>, kind: string) =>
      list.filter((n) => n.kind === kind);

    it('interés sin match avisa una sola vez al destinatario, con el @handle del actor y sin datos privados', async () => {
      const w = await world2();
      const interest = () =>
        post(w.creatorOwner, api.interact.path, {
          actorProfileId: w.creator.id,
          targetProfileId: w.brand.id,
          kind: 'interest',
        });
      expect((await interest()).body).toEqual({ matched: false, matchId: null });
      const list = await until(
        () => notifs(w.brandOwner),
        (l) => ofKind(l, 'interest_received').length > 0,
      );
      const [n] = ofKind(list, 'interest_received');
      Notification.parse({ ...n, readAt: null, createdAt: new Date().toISOString() });
      expect(n!.payload).toMatchObject({
        profileId: w.creator.id,
        targetProfileId: w.brand.id,
        handle: w.creator.handle,
      });
      // repetir el interés no duplica
      await interest();
      await interest();
      await sleep(SETTLE_MS);
      expect(ofKind(await notifs(w.brandOwner), 'interest_received')).toHaveLength(1);
      // el actor no recibe nada; un tercero tampoco ve el aviso ni el handle
      expect(ofKind(await notifs(w.creatorOwner), 'interest_received')).toHaveLength(0);
      const thirdList = JSON.stringify(await notifs(w.third));
      expect(thirdList).not.toContain(w.creator.handle);
      // sin correos ni ids de usuario en el payload
      const text = JSON.stringify(n);
      expect(text).not.toContain(w.creatorOwner.user.email);
      expect(text).not.toContain(w.creatorOwner.user.id);
    });

    it('descartar no avisa; el interés recíproco crea match (match_created) y no un segundo interest_received', async () => {
      const w = await world2();
      await post(w.creatorOwner, api.interact.path, {
        actorProfileId: w.creator.id,
        targetProfileId: w.brand.id,
        kind: 'dismiss',
      });
      await sleep(SETTLE_MS);
      expect(ofKind(await notifs(w.brandOwner), 'interest_received')).toHaveLength(0);

      await post(w.creatorOwner, api.interact.path, {
        actorProfileId: w.creator.id,
        targetProfileId: w.brand.id,
        kind: 'interest',
      });
      await until(
        () => notifs(w.brandOwner),
        (l) => ofKind(l, 'interest_received').length > 0,
      );
      const back = await post(w.brandOwner, api.interact.path, {
        actorProfileId: w.brand.id,
        targetProfileId: w.creator.id,
        kind: 'interest',
      });
      expect(back.body.matched).toBe(true);
      const mine = await until(
        () => notifs(w.creatorOwner),
        (l) => ofKind(l, 'match_created').length > 0,
      );
      expect(ofKind(mine, 'match_created')).toHaveLength(1);
      expect(ofKind(mine, 'interest_received')).toHaveLength(0);
    });

    it.fails(
      'FIN-M1 ráfaga de intereses simultáneos: un solo aviso (sin duplicados por carrera)',
      async () => {
        const w = await world2();
        await Promise.all(
          Array.from({ length: BURST }, () =>
            post(w.creatorOwner, api.interact.path, {
              actorProfileId: w.creator.id,
              targetProfileId: w.brand.id,
              kind: 'interest',
            }),
          ),
        );
        await until(
          () => notifs(w.brandOwner),
          (l) => ofKind(l, 'interest_received').length > 0,
        );
        await sleep(SETTLE_MS);
        expect(ofKind(await notifs(w.brandOwner), 'interest_received')).toHaveLength(1);
      },
    );

    it('la visita avisa una vez por día; no avisa de visitas propias, del mismo tipo ni de un tercero', async () => {
      const w = await world2();
      const view = (who: { jwt: string }, viewer: string, viewed: string) =>
        post(who, `/api/v1/profiles/${viewed}/views`, { viewerProfileId: viewer });
      expect((await view(w.creatorOwner, w.creator.id, w.brand.id)).body).toEqual({
        recorded: true,
      });
      expect((await view(w.creatorOwner, w.creator.id, w.brand.id)).body).toEqual({
        recorded: false,
      });
      const list = await until(
        () => notifs(w.brandOwner),
        (l) => ofKind(l, 'profile_viewed').length > 0,
      );
      await sleep(SETTLE_MS);
      const seen = ofKind(await notifs(w.brandOwner), 'profile_viewed');
      expect(list.length).toBeGreaterThan(0);
      expect(seen).toHaveLength(1);
      expect(seen[0]!.payload).toMatchObject({
        handle: w.creator.handle,
        targetProfileId: w.brand.id,
      });
      // mismo tipo (creator → creator) y propia no se registran ni avisan
      expect((await view(w.third, w.sameRole.id, w.creator.id)).body).toEqual({ recorded: false });
      expect((await view(w.creatorOwner, w.creator.id, w.creator.id)).body).toEqual({
        recorded: false,
      });
      // un tercero no puede registrar visitas en nombre de otro perfil
      expect((await view(w.third, w.creator.id, w.brand.id)).status).toBe(STATUS.FORBIDDEN);
      await sleep(SETTLE_MS);
      expect(ofKind(await notifs(w.creatorOwner), 'profile_viewed')).toHaveLength(0);
      expect(ofKind(await notifs(w.brandOwner), 'profile_viewed')).toHaveLength(1);
    });

    it('perfil sin dueño: no hay a quién avisar y la visita no se registra', async () => {
      const w = await world2();
      const orphan = await world.newProfile('brand', null);
      expect(
        (
          await post(w.creatorOwner, api.interact.path, {
            actorProfileId: w.creator.id,
            targetProfileId: orphan.id,
            kind: 'interest',
          })
        ).status,
      ).toBe(STATUS.OK);
      const { data } = await sb
        .from('notifications')
        .select('id')
        .contains('payload', { targetProfileId: orphan.id });
      expect(data ?? []).toHaveLength(0);
    });

    it('los avisos aparecen en los contadores de Visibilidad del destinatario', async () => {
      const w = await world2();
      await post(w.creatorOwner, api.interact.path, {
        actorProfileId: w.creator.id,
        targetProfileId: w.brand.id,
        kind: 'interest',
      });
      await post(w.creatorOwner, `/api/v1/profiles/${w.brand.id}/views`, {
        viewerProfileId: w.creator.id,
      });
      const s = VisibilitySummary.parse(
        (await get(w.brandOwner, `${api.visibilitySummary.path}?profileId=${w.brand.id}`)).body,
      );
      expect(s).toMatchObject({ interests7d: 1, views7d: 1 });
    });
  });

  // ---------------------------------------------------------------------------------------------------------
  describe('privacidad de los avisos tras una exclusión (ARCO)', () => {
    it.fails(
      'FIN-M2 al retirarse el actor, sus avisos ya entregados no conservan su @handle ni su nombre',
      async () => {
        const brandOwner = await newActor();
        const creatorOwner = await newActor();
        const brand = await world.newProfile('brand', brandOwner.user.id);
        const creator = await world.newProfile('creator', creatorOwner.user.id);
        await post(creatorOwner, `/api/v1/profiles/${brand.id}/views`, {
          viewerProfileId: creator.id,
        });
        await until(
          async () => (await get(brandOwner, api.notifications.path)).body.items as unknown[],
          (l) => l.length > 0,
        );
        await post(creatorOwner, `/api/v1/profiles/${creator.handle}/removal-requests`, {
          email: creatorOwner.user.email,
        });
        await sleep(SETTLE_MS);
        const after = JSON.stringify((await get(brandOwner, api.notifications.path)).body);
        expect(after).not.toContain(creator.handle);
      },
    );
  });

  // ---------------------------------------------------------------------------------------------------------
  describe('ruta de la demo contra el backend real (solo lectura)', () => {
    it('demo@: marcas, campañas con cotizaciones, sugeridos y métricas no vienen vacíos', async () => {
      const me = await get(company, api.me.path);
      expect(me.status).toBe(STATUS.OK);
      const brands = (me.body.profiles as Array<{ id: string; role: string }>).filter(
        (p) => p.role === 'brand',
      );
      expect(brands.length).toBe(2);
      const camps = await get(company, `${api.listCampaigns.path}?profileId=${ANDINA}`);
      expect(camps.body.items.length).toBeGreaterThan(0);
      const verano = camps.body.items.find((c: { name: string }) => c.name === 'Verano 2027');
      expect(verano.stats.quotes).toBe(5);
      const feed = await get(company, `${api.feed.path}?profileId=${ANDINA}&limit=12`);
      expect(feed.body.items.length).toBeGreaterThan(0);
    });

    it('demo-influencer@: visibilidad > 0 (7 y 30 días), interesados y visitas listados, avisos sin leer', async () => {
      const s = VisibilitySummary.parse(
        (await get(influencer, `${api.visibilitySummary.path}?profileId=${SOFI}`)).body,
      );
      expect(s.views7d).toBeGreaterThan(0);
      expect(s.views30d).toBeGreaterThanOrEqual(s.views7d);
      expect(s.interests30d).toBeGreaterThan(0);
      const views = await get(influencer, `${api.visibility.path}?profileId=${SOFI}&kind=view`);
      expect(views.body.items.length).toBeGreaterThan(0);
      const interests = await get(
        influencer,
        `${api.visibility.path}?profileId=${SOFI}&kind=interest`,
      );
      expect(interests.body.items.length).toBeGreaterThan(0);
      const n = (await get(influencer, api.notifications.path)).body.items as Array<{
        readAt: string | null;
      }>;
      expect(n.some((x) => x.readAt === null)).toBe(true);
      const q = await get(influencer, `${api.listQuotes.path}?profileId=${SOFI}`);
      expect(q.body.items.length).toBeGreaterThan(0);
    });
  });
});
