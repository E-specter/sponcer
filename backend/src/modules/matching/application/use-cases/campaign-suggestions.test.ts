import { describe, expect, it } from 'vitest';
import type { FeedItem } from '@sponcer/contracts';
import { ok } from '../../../../shared/result';
import { makeCampaignSuggestions } from './campaign-suggestions';

const LIMIT = 2;
const SCORE = 0.5;
const item = (id: string, niches: string[], city: string | null): FeedItem =>
  ({ card: { id, niches, city }, score: SCORE, reasons: [] }) as unknown as FeedItem;

const run = (over: { brand?: string; owner?: boolean; found?: boolean } = {}) => {
  const asked: unknown[] = [];
  const suggest = makeCampaignSuggestions({
    profiles: { isOwner: async () => over.owner ?? true },
    campaigns: {
      read: async () =>
        over.found === false
          ? null
          : {
              brandProfileId: over.brand ?? 'b',
              targetNiches: ['moda'],
              targetCities: ['lima'],
              quotedCreatorIds: ['quoted'],
            },
    },
    getFeed: async (_u, q) => {
      asked.push(q);
      return ok({
        items: [
          item('none', ['comida'], 'cusco'),
          item('quoted', ['moda'], 'lima'),
          item('city', ['comida'], 'lima'),
          item('both', ['moda'], 'lima'),
        ],
        nextCursor: null,
      });
    },
  });
  return { suggest, asked };
};

describe('campaignSuggestions', () => {
  it('excluye cotizados, prioriza nicho+ciudad e incluye ya vistos', async () => {
    const { suggest, asked } = run();
    const r = await suggest('u', 'c', { profileId: 'b', limit: LIMIT });
    expect(r.ok && r.value.map((i) => i.card.id)).toEqual(['both', 'city']);
    expect(asked[0]).toMatchObject({ includeInteracted: true });
  });

  it('FORBIDDEN si el perfil o la campaña son ajenos; NOT_FOUND si no existe', async () => {
    const code = async (o: Parameters<typeof run>[0]) => {
      const r = await run(o).suggest('u', 'c', { profileId: 'b', limit: LIMIT });
      return !r.ok && r.error.code;
    };
    expect(await code({ owner: false })).toBe('FORBIDDEN');
    expect(await code({ brand: 'otra' })).toBe('FORBIDDEN');
    expect(await code({ found: false })).toBe('NOT_FOUND');
  });
});
