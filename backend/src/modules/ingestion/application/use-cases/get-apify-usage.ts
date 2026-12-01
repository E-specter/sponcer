import type { IngestionApi } from '../ports/in/ingestion-api';
import type { SnapshotRepository } from '../ports/out/snapshot-repository';

/** Crédito de Apify del mes; null si la API no respondió. */
export type ApifyLimitsReader = () => Promise<{ usageUsd: number; limitUsd: number } | null>;

export const makeGetApifyUsage =
  (d: {
    snapshots: SnapshotRepository;
    limits: ApifyLimitsReader;
    now: () => Date;
  }): IngestionApi['getApifyUsage'] =>
  async () => {
    const now = d.now();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const [ingestionsThisMonth, limits] = await Promise.all([
      d.snapshots.countBySourceSince('apify', monthStart),
      d.limits().catch(() => null),
    ]);
    return {
      ingestionsThisMonth,
      usageUsd: limits?.usageUsd ?? null,
      limitUsd: limits?.limitUsd ?? null,
    };
  };
