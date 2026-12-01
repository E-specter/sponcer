import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { FeedItem, type DomainEvent } from '@sponcer/contracts';
import {
  demoInfluencer,
  demoUser,
  fixtureProfiles,
  fixtureSocial,
} from '@sponcer/contracts/fixtures';
import { createApp } from '../../app';
import { loadEnv } from '../../config/env';
import { createEventBus } from '../../shared/events/event-bus';
import { createAuthModule } from '../auth';
import { createClassificationModule } from '../classification';
import { createIngestionModule } from '../ingestion';
import { createProfilesModule } from '../profiles';
import { createQuotesModule } from '../quotes';
import { createMatchingModule } from './matching.module';

const OK = 200;
const FORBIDDEN = 403;
const COMPANY = { Authorization: `Bearer mock:${demoUser.id}` };
const INFLUENCER = { Authorization: `Bearer mock:${demoInfluencer.id}` };
const idOf = (handle: string) => fixtureProfiles.find((p) => p.snapshot.handle === handle)!.id;
const ANDINA = idOf('andina.snacks.demo'); // de la empresa demo
const SOFI = idOf('sofi.moda.demo'); // del influencer demo
const CAMPAIGN = fixtureSocial.campaigns.find((c) => c.brandProfileId === ANDINA)!.id;

async function setup() {
  const bus = createEventBus();
  const events: DomainEvent[] = [];
  bus.subscribe('InterestExpressed', (e) => void events.push(e));
  bus.subscribe('ProfileViewed', (e) => void events.push(e));
  const profiles = createProfilesModule({ adapter: 'mock', bus });
  const ingestion = createIngestionModule({ adapter: 'mock', bus });
  const classification = createClassificationModule({
    adapter: 'mock',
    bus,
    profiles: profiles.api,
    snapshots: ingestion.api,
  });
  await classification.api.classifyAll();
  const quotes = createQuotesModule({ adapter: 'mock', bus, profiles: profiles.api });
  const matching = createMatchingModule({
    adapter: 'mock',
    bus,
    profiles: profiles.api,
    classification: classification.api,
    weights: loadEnv({}).MATCH_WEIGHTS,
    campaigns: { read: (id) => quotes.api.getCampaignTargets(id) },
  });
  const auth = createAuthModule({ adapter: 'mock', bus, profiles: profiles.api });
  const app = createApp({
    env: loadEnv({}),
    authMiddleware: auth.middleware,
    routers: [matching.router],
  });
  return { app, events };
}

describe('GET /campaigns/:id/suggestions', () => {
  it('devuelve FeedItem[] a la marca dueña y 403 a otro usuario', async () => {
    const { app } = await setup();
    const url = `/api/v1/campaigns/${CAMPAIGN}/suggestions`;
    const mine = await request(app).get(url).query({ profileId: ANDINA }).set(COMPANY);
    expect(mine.status).toBe(OK);
    expect(FeedItem.array().parse(mine.body).length).toBeGreaterThan(0);
    const foreign = await request(app).get(url).query({ profileId: ANDINA }).set(INFLUENCER);
    expect(foreign.status).toBe(FORBIDDEN);
  });
});

describe('eventos de visibilidad', () => {
  it('InterestExpressed sin match y ProfileViewed solo si se registra', async () => {
    const { app, events } = await setup();
    const target = idOf('sabor.costa.demo');
    await request(app)
      .post('/api/v1/interactions')
      .set(INFLUENCER)
      .send({ actorProfileId: SOFI, targetProfileId: target, kind: 'interest' });
    expect(events).toEqual([
      { type: 'InterestExpressed', actorProfileId: SOFI, targetProfileId: target },
    ]);
    events.length = 0;
    const view = () =>
      request(app)
        .post(`/api/v1/profiles/${ANDINA}/views`)
        .set(INFLUENCER)
        .send({ viewerProfileId: SOFI });
    await view();
    await view(); // mismo día: no se registra
    expect(events).toEqual([
      { type: 'ProfileViewed', viewerProfileId: SOFI, viewedProfileId: ANDINA },
    ]);
  });
});
