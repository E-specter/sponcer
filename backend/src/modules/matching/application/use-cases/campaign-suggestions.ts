import type { FeedItem } from '@sponcer/contracts';
import { DomainError } from '../../../../shared/errors';
import { err, ok } from '../../../../shared/result';
import type { ProfilesApi } from '../../../profiles';
import type { CampaignSuggestions, GetFeed } from '../ports/in/matching-use-cases';
import type { CampaignTargetsReader } from '../ports/out/campaign-targets-reader';

/** Pool del que se eligen los sugeridos: el feed completo de la marca, reordenado por la campaña. */
const POOL = 100;

/** Solo la marca dueña de la campaña. Prioriza nichos y ciudades objetivo (score del feed como desempate). */
export const makeCampaignSuggestions =
  (d: {
    profiles: Pick<ProfilesApi, 'isOwner'>;
    campaigns: CampaignTargetsReader;
    getFeed: GetFeed;
  }): CampaignSuggestions =>
  async (userId, campaignId, { profileId, limit }) => {
    if (!(await d.profiles.isOwner(profileId, userId))) {
      return err(new DomainError('FORBIDDEN', 'El perfil no te pertenece'));
    }
    const campaign = await d.campaigns.read(campaignId);
    if (!campaign) return err(new DomainError('NOT_FOUND', 'Campaña no encontrada'));
    if (campaign.brandProfileId !== profileId) {
      return err(new DomainError('FORBIDDEN', 'La campaña no es de tu marca'));
    }
    const feed = await d.getFeed(userId, { profileId, limit: POOL, includeInteracted: true });
    if (!feed.ok) return feed;
    const quoted = new Set(campaign.quotedCreatorIds);
    const hits = (i: FeedItem) =>
      Number(i.card.niches.some((n) => campaign.targetNiches.includes(n))) +
      Number(!!i.card.city && campaign.targetCities.includes(i.card.city));
    const items = feed.value.items
      .filter((i) => !quoted.has(i.card.id))
      .map((item, pos) => ({ item, pos, h: hits(item) }))
      .sort((a, b) => b.h - a.h || a.pos - b.pos) // estable: dentro de cada grupo manda el score
      .slice(0, limit)
      .map((x) => x.item);
    return ok(items);
  };
