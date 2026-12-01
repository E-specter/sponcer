import { describe, expect, it } from 'vitest';
import type { DomainEvent } from '@sponcer/contracts';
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
  return { mod, events, advance: (h: number) => (clock = new Date(clock.getTime() + h * HOUR_MS)) };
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

  it('handle inválido: VALIDATION_ERROR', async () => {
    const r = await setup().mod.api.ingestProfile('Nombre Inválido');
    expect(!r.ok && r.error.code).toBe('VALIDATION_ERROR');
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
