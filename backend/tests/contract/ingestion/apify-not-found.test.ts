// Auditoría F9 (hallazgo M1). Respuesta REAL del actor `apify/instagram-profile-scraper` para un @handle que no existe
// (capturada el 2026-12-01): un único ítem con `error: "not_found"` y sin más campos. Hoy el mapper lo trata como
// cuenta privada/no profesional (falla cerrado), así que el panel de carga masiva muestra "No es cuenta profesional"
// en vez de "No existe en Instagram". Cuando se corrija en `apify-source` (rama `items[0].error === 'not_found'`),
// quitar `.fails`.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApifySource } from '../../../src/modules/ingestion/infrastructure/out/apify/apify-source';

const RAW_NOT_FOUND = {
  url: 'https://www.instagram.com/sponcer.noexiste.qzx7',
  username: 'sponcer.noexiste.qzx7',
  error: 'not_found',
  errorDescription: 'Profile does not exist',
};
const DATASET = 'ds1';
const items = vi.hoisted(() => ({ current: [] as unknown[] }));

vi.mock('apify-client', () => ({
  ApifyClient: class {
    actor = () => ({ call: async () => ({ defaultDatasetId: DATASET }) });
    dataset = () => ({ listItems: async () => ({ items: items.current }) });
  },
}));

describe('apify-source con un handle inexistente', () => {
  beforeEach(() => {
    items.current = [RAW_NOT_FOUND];
  });

  it.fails(
    'devuelve NOT_FOUND, no una cuenta privada/no profesional (FORBIDDEN en ingest)',
    async () => {
      const source = createApifySource({ token: 't', now: () => new Date() });
      const res = await source.fetchProfile('sponcer.noexiste.qzx7');
      expect(!res.ok && res.error.code).toBe('NOT_FOUND');
    },
  );

  it('hoy: el ítem se mapea como cuenta privada y no profesional (por eso FORBIDDEN)', async () => {
    const source = createApifySource({ token: 't', now: () => new Date() });
    const res = await source.fetchProfile('sponcer.noexiste.qzx7');
    expect(res.ok && res.value).toMatchObject({ isPrivate: true, isBusiness: false, followers: 0 });
  });
});
