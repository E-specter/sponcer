import { describe, expect, it } from 'vitest';
import type { DomainEvent } from '@sponcer/contracts';
import { fixtureProfiles } from '@sponcer/contracts/fixtures';
import { createEventBus } from '../../../../shared/events/event-bus';
import { createIngestionModule } from '../../ingestion.module';

const HOUR_MS = 3_600_000;
const BEFORE_TTL_HOURS = 23;
const AFTER_TTL_HOURS = 25;
const NEW_HANDLE = 'nuevo.perfil.demo';

function setup() {
  let clock = new Date('2026-11-25T10:00:00Z');
  const bus = createEventBus();
  const events: DomainEvent[] = [];
  bus.subscribe('ProfileIngested', (e) => void events.push(e));
  const mod = createIngestionModule({ adapter: 'mock', bus, now: () => clock });
  return {
    mod,
    bus,
    events,
    advance: (h: number) => (clock = new Date(clock.getTime() + h * HOUR_MS)),
  };
}

describe('IngestProfile', () => {
  it('ingiere un handle desconocido (perfil genérico determinista) y publica ProfileIngested', async () => {
    const s = setup();
    const a = await s.mod.api.ingestProfile(`@${NEW_HANDLE}`);
    expect(a.ok && a.value.cached).toBe(false);
    expect(s.events).toHaveLength(1);
    expect(await s.mod.api.getLatestSnapshot(NEW_HANDLE)).not.toBeNull();
  });

  it('no reingiere antes de 24 h y sí después', async () => {
    const s = setup();
    await s.mod.api.ingestProfile(NEW_HANDLE);
    s.advance(BEFORE_TTL_HOURS);
    const cached = await s.mod.api.ingestProfile(NEW_HANDLE);
    expect(cached.ok && cached.value.cached).toBe(true);
    expect(s.events).toHaveLength(1);
    s.advance(AFTER_TTL_HOURS - BEFORE_TTL_HOURS);
    const fresh = await s.mod.api.ingestProfile(NEW_HANDLE);
    expect(fresh.ok && fresh.value.cached).toBe(false);
    expect(s.events).toHaveLength(2);
  });

  it('handle excluido por ARCO: FORBIDDEN con reason blocked', async () => {
    const s = setup();
    s.bus.publish({ type: 'ProfileRemoved', profileId: 'p1', igHandle: NEW_HANDLE });
    await new Promise((r) => setTimeout(r, 0));
    const r = await s.mod.api.ingestProfile(NEW_HANDLE);
    expect(!r.ok && r.error.details).toEqual({ reason: 'blocked' });
  });

  it('handle inválido: VALIDATION_ERROR', async () => {
    const r = await setup().mod.api.ingestProfile('Nombre Inválido');
    expect(!r.ok && r.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('ADR-011: revisión de no profesionales', () => {
  const PERSONAL = fixtureProfiles.find((p) => !p.snapshot.isBusiness)!.snapshot;

  it('sin la opción rechaza; con ella devuelve el snapshot sin guardarlo ni publicar', async () => {
    const s = setup();
    const plain = await s.mod.api.ingestProfile(PERSONAL.handle, { force: true });
    expect(!plain.ok && plain.error.code).toBe('FORBIDDEN');
    expect(!plain.ok && plain.error.details).toEqual({ reason: 'not_professional' });
    const r = await s.mod.api.ingestProfile(PERSONAL.handle, {
      force: true,
      reviewNonProfessional: true,
    });
    expect(r.ok && r.value.needsReview).toBe(true);
    expect(s.events).toHaveLength(0);
  });

  it('storeSnapshot guarda el snapshot y lo deja como el más reciente', async () => {
    const s = setup();
    const { snapshotId } = await s.mod.api.storeSnapshot({ ...PERSONAL, handle: NEW_HANDLE });
    expect(snapshotId).not.toBe('');
    expect((await s.mod.api.getLatestSnapshot(NEW_HANDLE))?.isBusiness).toBe(false);
  });
});

describe('FetchLiveBio (mock)', () => {
  it('devuelve la bio sin cachear y añade el código pendiente', async () => {
    const s = setup();
    const before = await s.mod.api.fetchLiveBio(NEW_HANDLE);
    s.mod.setPendingCode?.(NEW_HANDLE, 'SPN-1234');
    const after = await s.mod.api.fetchLiveBio(NEW_HANDLE);
    expect(before.ok && before.value.biography).not.toContain('SPN-1234');
    expect(after.ok && after.value.biography).toContain('SPN-1234');
    expect(s.events).toHaveLength(0);
  });
});

describe('F9: force, purge y consumo', () => {
  it('force ignora el snapshot reciente', async () => {
    const s = setup();
    await s.mod.api.ingestProfile(NEW_HANDLE);
    const forced = await s.mod.api.ingestProfile(NEW_HANDLE, { force: true });
    expect(forced.ok && forced.value.cached).toBe(false);
    expect(s.events).toHaveLength(2);
  });

  it('purgeHandle borra los snapshots sin bloquear el handle', async () => {
    const s = setup();
    await s.mod.api.ingestProfile(NEW_HANDLE);
    await s.mod.api.purgeHandle(NEW_HANDLE);
    expect(await s.mod.api.getLatestSnapshot(NEW_HANDLE)).toBeNull();
    expect((await s.mod.api.ingestProfile(NEW_HANDLE)).ok).toBe(true);
  });

  it('getApifyUsage en mock: sin ingestas apify ni crédito', async () => {
    const u = await setup().mod.api.getApifyUsage();
    expect(u).toEqual({ ingestionsThisMonth: 0, usageUsd: null, limitUsd: null });
  });
});
