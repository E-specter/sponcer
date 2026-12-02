import { describe, expect, it } from 'vitest';
import { fixtureProfiles } from '@sponcer/contracts/fixtures';
import { createEventBus } from '../../../../shared/events/event-bus';
import { createProfilesMockAdapters } from '../../infrastructure/out/mock/mock-adapters';
import { createProfileAssembler } from '../profile-assembler';
import { makeAdminDecideReview, makeAdminListReviews } from './admin-reviews';

const HANDLE = 'cuenta.en.revision';
const snapshot = { ...fixtureProfiles[0]!.snapshot, handle: HANDLE, isBusiness: false };

const setup = async (blocked = false) => {
  const a = createProfilesMockAdapters();
  const bus = createEventBus();
  const events: string[] = [];
  bus.subscribe('ProfileIngested', (e) => void events.push(e.igHandle));
  const stored: string[] = [];
  const review = await a.reviews.addPending({
    handle: HANDLE,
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
        throw new Error('no debe llamar a la ingesta');
      },
      isBlocked: async () => blocked,
      storeSnapshot: async (s) => (stored.push(s.handle), { snapshotId: 'snap' }),
    },
    assembler: createProfileAssembler({
      snapshots: { getByHandle: async () => snapshot },
      classifications: a.classifications,
      services: a.services,
      now: () => new Date(0),
    }),
    bus,
    now: () => new Date(1),
  });
  return { a, review, decide, events, stored };
};

describe('adminDecideReview', () => {
  it('aprobar crea la ficha con el rol elegido desde el snapshot, sin ingesta, y publica ProfileIngested', async () => {
    const { a, review, decide, events, stored } = await setup();
    const r = await decide('adm@x.pe', review.id, { decision: 'approve', role: 'brand' });
    expect(r.ok && r.value.review).toMatchObject({ status: 'approved', decidedBy: 'adm@x.pe' });
    expect(r.ok && r.value.profile).toMatchObject({ handle: HANDLE, role: 'brand' });
    expect(await a.profiles.findByHandle(HANDLE)).toMatchObject({
      role: 'brand',
      ownerUserId: null,
    });
    expect(stored).toEqual([HANDLE]);
    expect(events).toEqual([HANDLE]);
  });

  it('rechazar solo marca: sin ficha ni evento', async () => {
    const { a, review, decide, events } = await setup();
    const r = await decide('adm@x.pe', review.id, { decision: 'reject' });
    expect(r.ok && r.value).toMatchObject({ review: { status: 'rejected' }, profile: null });
    expect(await a.profiles.findByHandle(HANDLE)).toBeNull();
    expect(events).toEqual([]);
  });

  it('decidir dos veces: CONFLICT; id desconocido: NOT_FOUND', async () => {
    const { review, decide } = await setup();
    await decide('adm@x.pe', review.id, { decision: 'reject' });
    const again = await decide('adm@x.pe', review.id, { decision: 'approve', role: 'creator' });
    expect(!again.ok && again.error.code).toBe('CONFLICT');
    const missing = await decide('adm@x.pe', crypto.randomUUID(), { decision: 'reject' });
    expect(!missing.ok && missing.error.code).toBe('NOT_FOUND');
  });
});

describe('adminDecideReview · ARCO', () => {
  it('aprobar un handle bloqueado: FORBIDDEN con reason blocked y la revisión sigue pendiente', async () => {
    const { a, review, decide } = await setup(true);
    const r = await decide('adm@x.pe', review.id, { decision: 'approve', role: 'creator' });
    expect(!r.ok && [r.error.code, r.error.details]).toEqual(['FORBIDDEN', { reason: 'blocked' }]);
    expect((await a.reviews.findById(review.id))?.status).toBe('pending');
  });
});

describe('adminListReviews', () => {
  it('filtra por estado y pagina', async () => {
    const { a, review, decide } = await setup();
    const list = makeAdminListReviews({ reviews: a.reviews });
    const pending = await list({ status: 'pending', limit: 10 });
    expect(pending.ok && pending.value.items.map((i) => i.id)).toEqual([review.id]);
    await decide('adm@x.pe', review.id, { decision: 'reject' });
    const none = await list({ status: 'pending', limit: 10 });
    expect(none.ok && none.value.items).toEqual([]);
    const rejected = await list({ status: 'rejected', limit: 1 });
    expect(rejected.ok && rejected.value).toMatchObject({ nextCursor: null });
  });
});
