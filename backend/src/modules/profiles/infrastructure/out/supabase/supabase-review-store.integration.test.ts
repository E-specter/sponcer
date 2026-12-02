// Revisiones manuales reales (ingestion_reviews). Se omite sin SUPABASE_URL; usa un handle propio y lo borra.
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { afterAll, describe, expect, it } from 'vitest';
import { genericSnapshot } from '../../../../ingestion/infrastructure/out/mock/mock-adapters';
import { createSupabaseReviewStore } from './supabase-adapters';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SUFFIX_LENGTH = 8;

describe.skipIf(!url || !key)('ingestion_reviews (Supabase local)', () => {
  const db = createClient(url ?? 'http://unused', key ?? 'unused', {
    auth: { persistSession: false },
  });
  const handle = `it_rev_${randomUUID().slice(0, SUFFIX_LENGTH)}.demo`;
  afterAll(async () => void (await db.from('ingestion_reviews').delete().eq('ig_handle', handle)));

  it('una pendiente por handle, listado por estado y decisión atómica', async () => {
    const store = createSupabaseReviewStore(db);
    const snapshot = { ...genericSnapshot(handle, new Date()), isBusiness: false };
    const add = () =>
      store.addPending({
        handle,
        role: 'creator',
        snapshot,
        requestedBy: 'it@x.pe',
        createdAt: new Date(),
      });
    const first = await add();
    await expect(add()).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(await store.findPendingByHandle(handle)).toMatchObject({ id: first.id });
    expect(
      (await store.list({ status: 'pending', offset: 0, limit: 500 })).items.map((r) => r.id),
    ).toContain(first.id);

    const decision = { status: 'approved' as const, by: 'adm@x.pe', at: new Date() };
    expect(await store.decide(first.id, decision)).toBe(true);
    expect(await store.decide(first.id, decision)).toBe(false);
    expect(await store.findById(first.id)).toMatchObject({
      status: 'approved',
      decidedBy: 'adm@x.pe',
    });
    expect(await store.findPendingByHandle(handle)).toBeNull();
    await expect(add()).resolves.toMatchObject({ status: 'pending' });
  });
});
