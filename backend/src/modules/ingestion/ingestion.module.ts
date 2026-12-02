import type { SupabaseClient } from '@supabase/supabase-js';
import type { AdapterMode } from '../../config/env';
import type { EventBus } from '../../shared/events/event-bus';
import type { IngestionApi } from './application/ports/in/ingestion-api';
import type { InstagramSource } from './application/ports/out/instagram-source';
import { makeFetchLiveBio } from './application/use-cases/fetch-live-bio';
import { makeGetApifyUsage } from './application/use-cases/get-apify-usage';
import { makeGetLatestSnapshot } from './application/use-cases/get-latest-snapshot';
import { makeHandleProfileRemoved } from './application/use-cases/handle-profile-removed';
import { SNAPSHOT_RETENTION } from './domain/snapshot-freshness';
import { makeIngestProfile } from './application/use-cases/ingest-profile';
import { createSupabaseImageStore } from './infrastructure/out/storage/supabase-image-store';
import { createApifyLimits } from './infrastructure/out/apify/apify-limits';
import { createApifySource } from './infrastructure/out/apify/apify-source';
import {
  createSupabaseBlocklist,
  createSupabaseSnapshotRepository,
} from './infrastructure/out/supabase/supabase-repositories';
import {
  createInMemoryBlocklist,
  createInMemorySnapshotRepository,
  createMockImageStore,
  createMockInstagramSource,
} from './infrastructure/out/mock/mock-adapters';

export interface IngestionModule {
  api: IngestionApi;
  /** Solo con el adaptador mock: el reclamo de auth pega aquí su código en la bio "en vivo". */
  setPendingCode?: (handle: string, code: string) => void;
}

export function createIngestionModule(deps: {
  adapter: AdapterMode;
  bus: EventBus;
  /** Requerido con `adapter: 'real'` (APIFY_TOKEN). */
  apifyToken?: string;
  /** Requerido con `adapter: 'real'` (cliente service_role). */
  supabase?: SupabaseClient;
  now?: () => Date;
}): IngestionModule {
  const now = deps.now ?? (() => new Date());
  const real = deps.adapter === 'real';
  if (real && !deps.apifyToken) throw new Error('ADAPTER_INGESTION=real requiere APIFY_TOKEN');
  if (real && !deps.supabase)
    throw new Error('ADAPTER_INGESTION=real requiere un cliente Supabase');
  const snapshots = real
    ? createSupabaseSnapshotRepository(deps.supabase!)
    : createInMemorySnapshotRepository();
  const blocklist = real ? createSupabaseBlocklist(deps.supabase!) : createInMemoryBlocklist();
  const mock = real ? null : createMockInstagramSource(now);
  const source: InstagramSource =
    mock ?? createApifySource({ token: deps.apifyToken as string, now });

  const images = real ? createSupabaseImageStore({ db: deps.supabase! }) : createMockImageStore();
  const onRemoved = makeHandleProfileRemoved({ blocklist, snapshots, images });
  deps.bus.subscribe('ProfileRemoved', (e) => onRemoved(e.igHandle));

  return {
    api: {
      ingestProfile: makeIngestProfile({
        source,
        snapshots,
        blocklist,
        images,
        bus: deps.bus,
        now,
      }),
      storeSnapshot: async (snapshot) => {
        const profilePicUrl = await images.store(snapshot.handle, snapshot.profilePicUrl);
        const saved = await snapshots.save({ ...snapshot, profilePicUrl });
        await snapshots.prune(snapshot.handle, SNAPSHOT_RETENTION);
        return { snapshotId: saved.id };
      },
      isBlocked: (handle) => blocklist.isBlocked(handle),
      fetchLiveBio: makeFetchLiveBio({ source }),
      getLatestSnapshot: makeGetLatestSnapshot({ snapshots }),
      purgeHandle: async (handle) => {
        await snapshots.deleteByHandle(handle);
        await images.deleteAll(handle);
      },
      getApifyUsage: makeGetApifyUsage({
        snapshots,
        limits: real ? createApifyLimits(deps.apifyToken as string) : async () => null,
        now,
      }),
    },
    setPendingCode: mock?.setPendingCode,
  };
}
