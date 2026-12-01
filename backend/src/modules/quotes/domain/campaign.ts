import type { Campaign, CampaignStats, CampaignStatus, QuoteRecord } from '@sponcer/contracts';

/** Campaña persistida (sin el avance, que se calcula con sus cotizaciones). */
export type CampaignRecord = Omit<Campaign, 'stats'>;

const ORDER: Record<CampaignStatus, number> = { draft: 0, active: 1, closed: 2 };

/** El estado solo avanza (borrador → activa → cerrada); quedarse igual es válido. */
export const canAdvance = (from: CampaignStatus, to: CampaignStatus): boolean =>
  ORDER[to] >= ORDER[from];

/** Una cotización está abierta mientras no sea terminal (rechazada, completada o cancelada). */
export const isOpenQuote = (q: Pick<QuoteRecord, 'status'>): boolean =>
  !['rejected', 'completed', 'cancelled'].includes(q.status);

/** Cotizaciones por estado y monto comprometido (aceptadas o completadas). */
export function campaignStats(quotes: QuoteRecord[]): CampaignStats {
  const byStatus: Record<string, number> = {};
  for (const q of quotes) byStatus[q.status] = (byStatus[q.status] ?? 0) + 1;
  const committedPen = quotes
    .filter((q) => q.status === 'accepted' || q.status === 'completed')
    .reduce((sum, q) => sum + (q.amountPen ?? 0), 0);
  return { quotes: quotes.length, byStatus, committedPen };
}

const isDecided = (q: Pick<QuoteRecord, 'status'>) =>
  ['accepted', 'completed', 'rejected'].includes(q.status);
const isWon = (q: Pick<QuoteRecord, 'status'>) => ['accepted', 'completed'].includes(q.status);

/** Métricas de un conjunto de cotizaciones; `followers` da los seguidores por creador. */
export function quoteMetrics(quotes: QuoteRecord[], followers: Map<string, number>) {
  const decided = quotes.filter(isDecided).length;
  const wonCreators = new Set(quotes.filter(isWon).map((q) => q.creatorProfileId));
  return {
    ...campaignStats(quotes),
    acceptanceRate: decided ? quotes.filter(isWon).length / decided : null,
    creatorsQuoted: new Set(quotes.map((q) => q.creatorProfileId)).size,
    estimatedReach: [...wonCreators].reduce((sum, id) => sum + (followers.get(id) ?? 0), 0),
  };
}
