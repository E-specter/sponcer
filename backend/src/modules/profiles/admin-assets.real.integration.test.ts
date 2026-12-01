// Asignación simulada y listado de F9 contra Supabase local. Se omite sin SUPABASE_URL o sin la migración de ADR-010.
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createEventBus } from '../../shared/events/event-bus';
import { createProfileAssembler } from './application/profile-assembler';
import {
  makeAdminAssignProfile,
  makeAdminListProfiles,
} from './application/use-cases/admin-assets';
import { createProfilesMockAdapters } from './infrastructure/out/mock/mock-adapters';
import { createSupabaseAccountDirectory } from './infrastructure/out/supabase/supabase-account-directory';
import {
  createSupabaseProfileRepository,
  createSupabaseServiceRepository,
} from './infrastructure/out/supabase/supabase-adapters';

const SUFFIX_LENGTH = 8;
const COMPANY_EMAIL = 'usuario2@sponcer.local';
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

describe.skipIf(!url || !key)('admin assets real (Supabase local)', () => {
  const db = createClient(url ?? 'http://unused', key ?? 'unused', {
    auth: { persistSession: false },
  });
  const handle = `it_f9_${randomUUID().slice(0, SUFFIX_LENGTH)}.demo`;
  const profile = { id: randomUUID(), ig_handle: handle, role: 'creator', status: 'unclaimed' };
  let migrated = false;
  const cleanup = () => db.from('profiles').delete().eq('ig_handle', handle);

  beforeAll(async () => {
    migrated = !(await db.from('profiles').select('simulated_claim').limit(1)).error;
    if (!migrated) return;
    const ins = await db.from('profiles').insert(profile);
    if (ins.error) throw new Error(ins.error.message);
  });
  afterAll(async () => {
    if (migrated) await cleanup();
  });

  it('assign liga la empresa, marca simulated_claim y el listado muestra al dueño', async (ctx) => {
    if (!migrated) return ctx.skip();
    const repo = createSupabaseProfileRepository(db);
    const accounts = createSupabaseAccountDirectory(db);
    const mock = createProfilesMockAdapters();
    const assembler = createProfileAssembler({
      snapshots: { getByHandle: async () => null },
      classifications: { getByProfileId: async () => null },
      services: createSupabaseServiceRepository(db),
      now: () => new Date(),
    });
    const assign = makeAdminAssignProfile({
      reader: repo,
      writer: repo,
      accounts,
      assembler,
      bus: createEventBus(),
    });
    const done = await assign('admin@x.pe', profile.id, COMPANY_EMAIL);
    expect(done.ok && done.value).toMatchObject({ role: 'brand', status: 'verified' });
    const row = await db
      .from('profiles')
      .select('owner_user_id, company_id, simulated_claim')
      .eq('id', profile.id)
      .single();
    expect(row.data).toMatchObject({ simulated_claim: true });
    expect(row.data?.company_id).not.toBeNull();
    const again = await assign('admin@x.pe', profile.id, COMPANY_EMAIL);
    expect(!again.ok && again.error.code).toBe('CONFLICT');

    const list = await makeAdminListProfiles({
      reader: repo,
      snapshots: mock.snapshots,
      classifications: mock.classifications,
      accounts,
    })({ q: handle, limit: 10 });
    expect(list.ok && list.value.items[0]).toMatchObject({
      ownerEmail: COMPANY_EMAIL,
      simulatedClaim: true,
    });
  });
});
