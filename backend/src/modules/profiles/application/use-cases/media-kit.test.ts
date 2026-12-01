import { describe, expect, it } from 'vitest';
import { fixtureProfiles } from '@sponcer/contracts/fixtures';
import { createProfileAssembler } from '../profile-assembler';
import { createProfilesMockAdapters } from '../../infrastructure/out/mock/mock-adapters';
import { makeGetMediaKit, makeSetMediaKitVisibility } from './media-kit';

const byHandle = (h: string) => fixtureProfiles.find((p) => p.snapshot.handle === h)!;
const sofi = byHandle('sofi.moda.demo');
const brand = byHandle('kallpa.sport.demo');

function setup() {
  const a = createProfilesMockAdapters();
  const assembler = createProfileAssembler({ ...a, now: () => new Date('2026-12-01T00:00:00Z') });
  return {
    a,
    set: makeSetMediaKitVisibility({ reader: a.profiles, writer: a.profiles }),
    get: makeGetMediaKit({ reader: a.profiles, assembler }),
  };
}

describe('media kit', () => {
  it('404 hasta que el dueño lo publica; luego es público y no filtra correo', async () => {
    const { set, get } = setup();
    const before = await get(sofi.snapshot.handle);
    expect(!before.ok && before.error.code).toBe('NOT_FOUND');
    expect(await set(sofi.ownerUserId!, sofi.id, true)).toEqual({
      ok: true,
      value: { public: true },
    });
    const kit = await get(sofi.snapshot.handle);
    expect(kit.ok && kit.value.card.handle).toBe(sofi.snapshot.handle);
    expect(JSON.stringify(kit)).not.toContain('@gmail');
  });

  it('solo el dueño (FORBIDDEN) y solo creators (VALIDATION_ERROR)', async () => {
    const { set } = setup();
    const other = await set(brand.ownerUserId!, sofi.id, true);
    expect(!other.ok && other.error.code).toBe('FORBIDDEN');
    const asBrand = await set(brand.ownerUserId!, brand.id, true);
    expect(!asBrand.ok && asBrand.error.code).toBe('VALIDATION_ERROR');
  });

  it('un perfil removido no se sirve aunque estuviera publicado', async () => {
    const { a, set, get } = setup();
    await set(sofi.ownerUserId!, sofi.id, true);
    const p = (await a.profiles.findById(sofi.id))!;
    await a.profiles.save({ ...p, status: 'removed' });
    const r = await get(sofi.snapshot.handle);
    expect(!r.ok && r.error.code).toBe('NOT_FOUND');
  });
});
