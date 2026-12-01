import type { CampaignMetricsSummary } from '@sponcer/contracts';
import { DomainError } from '../../../../shared/errors';
import { err, ok } from '../../../../shared/result';
import type { ProfilesApi } from '../../../profiles';
import { quoteMetrics } from '../../domain/campaign';
import type { CampaignMetricsUseCase } from '../ports/in/quotes-use-cases';
import type { CampaignRepository } from '../ports/out/campaign-repository';
import type { QuoteRepository } from '../ports/out/quote-repository';

export const makeCampaignMetrics =
  (d: {
    campaigns: CampaignRepository;
    quotes: QuoteRepository;
    profiles: ProfilesApi;
  }): CampaignMetricsUseCase =>
  async (userId, profileId) => {
    const brand = (await d.profiles.listByOwner(userId)).find((p) => p.id === profileId);
    if (!brand) return err(new DomainError('FORBIDDEN', 'El perfil no es tuyo'));
    if (brand.role !== 'brand')
      return err(new DomainError('FORBIDDEN', 'Solo las marcas tienen métricas de campañas'));

    const campaigns = await d.campaigns.listByBrand(profileId); // más reciente primero
    const quotesBy = await Promise.all(campaigns.map((c) => d.quotes.listByCampaign(c.id)));
    const all = quotesBy.flat();
    const cards = await d.profiles.getCards([...new Set(all.map((q) => q.creatorProfileId))]);
    const followers = new Map(cards.map((c) => [c.id, c.followers]));

    const rows = campaigns.map((c, i) => ({
      campaign: { id: c.id, name: c.name, kind: c.kind, status: c.status },
      budgetPen: c.budgetPen,
      ...quoteMetrics(quotesBy[i]!, followers),
    }));
    const summary: CampaignMetricsSummary = {
      totals: {
        ...quoteMetrics(all, followers),
        campaigns: campaigns.length,
        budgetPen: campaigns.reduce((sum, c) => sum + (c.budgetPen ?? 0), 0),
      },
      campaigns: rows,
    };
    return ok(summary);
  };
