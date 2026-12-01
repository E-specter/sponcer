import { describe, expect, it } from 'vitest';
import type { QuoteRecord } from '@sponcer/contracts';
import { fixtureProfiles, fixtureSocial } from '@sponcer/contracts/fixtures';
import { createEventBus } from '../../../../shared/events/event-bus';
import { createProfilesModule } from '../../../profiles';
import { quoteMetrics } from '../../domain/campaign';
import {
  createMockCampaignRepository,
  createMockQuoteRepository,
} from '../../infrastructure/out/mock/mock-adapters';
import { makeCampaignMetrics } from './campaign-metrics';

const profile = (handle: string) => fixtureProfiles.find((p) => p.snapshot.handle === handle)!;
const rumbo = profile('rumbo.viajes.demo');
const sofi = profile('sofi.moda.demo');
const campaign = fixtureSocial.campaigns.find((c) => c.brandProfileId === rumbo.id)!;
const base = fixtureSocial.quotes[0]!;
const quote = (
  id: string,
  status: QuoteRecord['status'],
  creator: string,
  amountPen: number | null,
): QuoteRecord => ({
  ...base,
  id,
  campaignId: campaign.id,
  requesterProfileId: rumbo.id,
  creatorProfileId: creator,
  status,
  amountPen,
});

describe('quoteMetrics', () => {
  it('sin cotizaciones decididas la tasa es null y el alcance 0', () => {
    const m = quoteMetrics([quote('a', 'sent', 'c1', 100)], new Map([['c1', 10]]));
    expect(m).toMatchObject({ acceptanceRate: null, estimatedReach: 0, creatorsQuoted: 1 });
  });

  it('tasa = (aceptadas+completadas)/(+rechazadas); alcance solo de creadores ganados', () => {
    const qs = [
      quote('a', 'accepted', 'c1', 100),
      quote('b', 'completed', 'c2', 50),
      quote('c', 'rejected', 'c3', null),
      quote('d', 'sent', 'c4', null),
    ];
    const followers = new Map([
      ['c1', 1000],
      ['c2', 500],
      ['c3', 9999],
      ['c4', 7777],
    ]);
    expect(quoteMetrics(qs, followers)).toMatchObject({
      acceptanceRate: 2 / 3,
      estimatedReach: 1500,
      creatorsQuoted: 4,
      committedPen: 150,
      quotes: 4,
    });
  });
});

describe('campaignMetrics', () => {
  const setup = () => {
    const quotes = createMockQuoteRepository();
    const campaigns = createMockCampaignRepository();
    const profiles = createProfilesModule({ adapter: 'mock', bus: createEventBus() }).api;
    return makeCampaignMetrics({ quotes, campaigns, profiles });
  };

  it('devuelve totales y una fila por campaña de la marca propia', async () => {
    const r = await setup()(rumbo.ownerUserId!, rumbo.id);
    if (!r.ok) throw new Error('setup');
    const row = r.value.campaigns.find((c) => c.campaign.id === campaign.id)!;
    expect(row.estimatedReach).toBeGreaterThanOrEqual(0);
    expect(r.value.totals.campaigns).toBe(r.value.campaigns.length);
    expect(r.value.totals.quotes).toBe(r.value.campaigns.reduce((s, c) => s + c.quotes, 0));
  });

  it('FORBIDDEN si el perfil no es del usuario o no es marca', async () => {
    const run = setup();
    const other = await run(rumbo.ownerUserId!, profile('kallpa.sport.demo').id);
    expect(!other.ok && other.error.code).toBe('FORBIDDEN');
    const creator = await run(sofi.ownerUserId!, sofi.id);
    expect(!creator.ok && creator.error.code).toBe('FORBIDDEN');
  });
});
