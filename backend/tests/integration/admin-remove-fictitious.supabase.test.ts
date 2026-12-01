// Auditoría F9: adminRemoveFictitious contra Supabase local, aislado a perfiles propios (prefijo aud_f9_).
// Comprueba que (1) el borrado en bloque no falla por el FK `quotes.service_id ... on delete restrict`,
// (2) solo se borra lo ficticio (snapshot mock) y no los reales ni los demás, y (3) qué queda colgando.
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeAdminRemoveFictitious } from '../../src/modules/profiles/application/use-cases/admin-assets';
import { createSupabaseProfileRepository } from '../../src/modules/profiles/infrastructure/out/supabase/supabase-adapters';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SUFFIX = 8;
const PRICE = 100;
const PER_PAGE = 1000;
const FICTITIOUS = 2;
const sfx = randomUUID().slice(0, SUFFIX);
const FICT_CREATOR = `aud_f9_c_${sfx}.demo`;
const FICT_BRAND = `aud_f9_b_${sfx}.demo`;
const REAL_BRAND = `aud_f9_r_${sfx}`;
const DEMO_EMAIL = 'demo@sponcer.local';

describe.skipIf(!url || !key)('adminRemoveFictitious (Supabase local, aislado)', () => {
  const db = createClient(url ?? 'http://unused', key ?? 'unused', {
    auth: { persistSession: false },
  });
  const ids = { creator: randomUUID(), brand: randomUUID(), real: randomUUID() };
  const handles = [FICT_CREATOR, FICT_BRAND, REAL_BRAND];
  let notificationId = '';
  let matchId = '';

  const cleanup = async () => {
    await db
      .from('notifications')
      .delete()
      .eq('id', notificationId || randomUUID());
    await db.from('profiles').delete().in('ig_handle', handles);
  };

  beforeAll(async () => {
    const ins = await db.from('profiles').insert([
      { id: ids.creator, ig_handle: FICT_CREATOR, role: 'creator', status: 'unclaimed' },
      { id: ids.brand, ig_handle: FICT_BRAND, role: 'brand', status: 'unclaimed' },
      { id: ids.real, ig_handle: REAL_BRAND, role: 'brand', status: 'unclaimed' },
    ]);
    if (ins.error) throw new Error(ins.error.message);
    const svc = await db
      .from('creator_services')
      .insert({
        profile_id: ids.creator,
        type: 'publicacion-patrocinada',
        format: 'post',
        price_pen: PRICE,
      })
      .select('id')
      .single();
    if (svc.error) throw new Error(svc.error.message);
    const camp = await db
      .from('campaigns')
      .insert({ brand_profile_id: ids.brand, name: 'aud', kind: 'other', starts_on: '2026-12-01' })
      .select('id')
      .single();
    if (camp.error) throw new Error(camp.error.message);
    const quote = await db.from('quotes').insert({
      service_id: svc.data.id,
      campaign_id: camp.data.id,
      creator_profile_id: ids.creator,
      requester_profile_id: ids.brand,
      status: 'sent',
      amount_pen: PRICE,
      message: 'aud',
    });
    if (quote.error) throw new Error(quote.error.message);
    const match = await db
      .from('matches')
      .insert({ creator_profile_id: ids.creator, brand_profile_id: ids.brand })
      .select('id')
      .single();
    if (match.error) throw new Error(match.error.message);
    matchId = match.data.id;
    const users = await db.auth.admin.listUsers({ page: 1, perPage: PER_PAGE });
    const demo = users.data.users.find((u) => u.email === DEMO_EMAIL);
    if (!demo) throw new Error('falta la cuenta demo');
    const note = await db
      .from('notifications')
      .insert({
        user_id: demo.id,
        kind: 'match_created',
        payload: { matchId, profileId: ids.creator },
      })
      .select('id')
      .single();
    if (note.error) throw new Error(note.error.message);
    notificationId = note.data.id;
  });
  afterAll(cleanup);

  it('borra solo lo ficticio (aunque tenga cotizaciones con servicio) y deja intacto lo real', async () => {
    const repo = createSupabaseProfileRepository(db);
    const purged: string[] = [];
    const run = makeAdminRemoveFictitious({
      reader: repo,
      writer: repo,
      // Solo MIS perfiles ficticios cuentan como mock: el resto de la BD se trata como real y no se toca.
      snapshots: {
        getByHandle: async (h) =>
          ({ source: [FICT_CREATOR, FICT_BRAND].includes(h) ? 'mock' : 'apify' }) as never,
      },
      purgeHandle: async (h) => void purged.push(h),
    });
    const before = (await db.from('profiles').select('id', { count: 'exact', head: true })).count;
    const res = await run('audit@x.pe');
    expect(res.ok && res.value).toEqual({ removed: FICTITIOUS });
    expect(purged.sort()).toEqual([FICT_BRAND, FICT_CREATOR].sort());

    const left = await db.from('profiles').select('ig_handle').in('ig_handle', handles);
    expect(left.data?.map((r) => r.ig_handle)).toEqual([REAL_BRAND]);
    const after = (await db.from('profiles').select('id', { count: 'exact', head: true })).count;
    expect((before ?? 0) - (after ?? 0)).toBe(FICTITIOUS);

    // Cascada: cotizaciones, campañas, matches y servicios desaparecen.
    const checks = [
      ['quotes', 'creator_profile_id'],
      ['campaigns', 'brand_profile_id'],
      ['matches', 'creator_profile_id'],
    ] as const;
    const rows = await Promise.all(
      checks.map(([table, col]) =>
        db.from(table).select('id').eq(col, ids.creator).or(`${col}.eq.${ids.brand}`),
      ),
    );
    expect(rows.map((r) => r.data)).toEqual(checks.map(() => []));
  });

  it('colgando: la notificación del match borrado sigue existiendo (enlace muerto, no rompe la campana)', async () => {
    const note = await db.from('notifications').select('id, payload').eq('id', notificationId);
    expect(note.data).toHaveLength(1);
    const match = await db.from('matches').select('id').eq('id', matchId);
    expect(match.data).toEqual([]);
  });
});
