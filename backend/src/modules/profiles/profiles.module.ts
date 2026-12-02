import type { Router } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AdapterMode } from '../../config/env';
import { DomainError } from '../../shared/errors';
import { err } from '../../shared/result';
import { createWindowLimiter } from '../../shared/rate-limit';
import type { OnDemandIngester } from './application/ports/out/on-demand-ingester';
import type { EventBus } from '../../shared/events/event-bus';
import type { ProfilesApi } from './application/ports/in/profiles-api';
import type { ClassificationReader } from './application/ports/out/classification-reader';
import type { SnapshotReader } from './application/ports/out/snapshot-reader';
import { createProfileAssembler } from './application/profile-assembler';
import {
  makeAdminListRemovals,
  makeAdminReviewRemoval,
} from './application/use-cases/admin-removals';
import { makeAdminDecideReview, makeAdminListReviews } from './application/use-cases/admin-reviews';
import { makeAdminAddProfile } from './application/use-cases/admin-add-profile';
import {
  makeAdminApifyUsage,
  makeAdminAssignProfile,
  makeAdminListProfiles,
  makeAdminRefreshProfile,
  makeAdminRemoveFictitious,
  makeAdminRemoveProfile,
} from './application/use-cases/admin-assets';
import { makeClaimProfile } from './application/use-cases/claim-profile';
import { makeGetProfile } from './application/use-cases/get-profile';
import { makeGetMediaKit, makeSetMediaKitVisibility } from './application/use-cases/media-kit';
import { makeProfileQueries } from './application/use-cases/profile-queries';
import { makePutServices } from './application/use-cases/put-services';
import { makeRequestRemoval } from './application/use-cases/request-removal';
import { makeUpdateDeclared } from './application/use-cases/update-declared';
import { createProfilesRouter } from './infrastructure/in/http/profiles.routes';
import { createProfilesMockAdapters } from './infrastructure/out/mock/mock-adapters';
import { createSupabaseAccountDirectory } from './infrastructure/out/supabase/supabase-account-directory';
import {
  createSupabaseProfileClaimer,
  createSupabaseProfileRepository,
  createSupabaseRemovalStore,
  createSupabaseReviewStore,
  createSupabaseServiceRepository,
} from './infrastructure/out/supabase/supabase-adapters';

const ON_DEMAND_INGESTS_PER_HOUR = 10;
const HOUR_MS = 3_600_000;

export interface ProfilesModule {
  api: ProfilesApi;
  router: Router;
}

export function createProfilesModule(deps: {
  adapter: AdapterMode;
  bus: EventBus;
  /** Integración: lector sobre `IngestionApi.getLatestSnapshot`. Por defecto, mock de fixtures. */
  snapshots?: SnapshotReader;
  /** Integración: ingesta bajo demanda de handles desconocidos (RF-01). Sin él, un handle desconocido es NOT_FOUND. */
  ingester?: OnDemandIngester;
  /** Integración: lector sobre `ClassificationApi.getClassification`. Por defecto, mock de fixtures. */
  classifications?: ClassificationReader;
  /** Requerido con `adapter: 'real'` (cliente service_role). */
  supabase?: SupabaseClient;
  /** F9: borra snapshots y fotos de un handle sin bloquearlo (retiro de ficticios). Sin él, no se limpian. */
  purgeHandle?: (handle: string) => Promise<void>;
  /** F9: consumo de Apify del mes (ingestion). Sin él, todo en cero/null. */
  apifyUsage?: () => Promise<{
    ingestionsThisMonth: number;
    usageUsd: number | null;
    limitUsd: number | null;
  }>;
  /** ADMIN_EMAILS ∪ admin_users: pueden revisar exclusiones y dar altas manuales. */
  isAdmin?: (email: string) => Promise<boolean>;
  now?: () => Date;
}): ProfilesModule {
  const now = deps.now ?? (() => new Date());
  const mock = createProfilesMockAdapters();
  if (deps.adapter === 'real' && !deps.supabase)
    throw new Error('ADAPTER_PROFILES=real requiere el cliente Supabase');
  // Real: tablas en Supabase; snapshots y clasificación vienen de ingestion/classification (`deps`), no del mock.
  const a =
    deps.adapter === 'real' && deps.supabase
      ? {
          ...mock,
          profiles: createSupabaseProfileRepository(deps.supabase, now),
          services: createSupabaseServiceRepository(deps.supabase),
          removals: createSupabaseRemovalStore(deps.supabase),
          reviews: createSupabaseReviewStore(deps.supabase),
          claimer: createSupabaseProfileClaimer(deps.supabase),
          accounts: createSupabaseAccountDirectory(deps.supabase),
        }
      : mock;
  const assembler = createProfileAssembler({
    snapshots: deps.snapshots ?? a.snapshots,
    classifications: deps.classifications ?? a.classifications,
    services: a.services,
    now,
  });

  const snapshots = deps.snapshots ?? a.snapshots;
  const classifications = deps.classifications ?? a.classifications;

  // ARCO (RNF-05): una exclusión también borra las revisiones pendientes (con su snapshot) del handle.
  deps.bus.subscribe('ProfileRemoved', (e) => a.reviews.deleteByHandle(e.igHandle));

  return {
    api: {
      ...makeProfileQueries({ reader: a.profiles, services: a.services, assembler }),
      claimProfile: makeClaimProfile({ claimer: a.claimer }),
    },
    router: createProfilesRouter({
      isAdmin: deps.isAdmin ?? (async () => false),
      adminAddProfile: async (...args) =>
        deps.ingester
          ? makeAdminAddProfile({
              profiles: a.profiles,
              writer: a.profiles,
              assembler,
              ingester: deps.ingester,
              reviews: a.reviews,
              bus: deps.bus,
              now,
            })(...args)
          : err(new DomainError('UPSTREAM_ERROR', 'La ingesta no está disponible')),
      adminListReviews: makeAdminListReviews({ reviews: a.reviews }),
      adminDecideReview: async (...args) =>
        deps.ingester
          ? makeAdminDecideReview({
              reviews: a.reviews,
              profiles: a.profiles,
              writer: a.profiles,
              ingester: deps.ingester,
              assembler,
              bus: deps.bus,
              now,
            })(...args)
          : err(new DomainError('UPSTREAM_ERROR', 'La ingesta no está disponible')),
      adminListProfiles: makeAdminListProfiles({
        reader: a.profiles,
        snapshots,
        classifications,
        accounts: a.accounts,
      }),
      adminRefreshProfile: async (...args) =>
        deps.ingester
          ? makeAdminRefreshProfile({
              reader: a.profiles,
              ingester: deps.ingester,
              assembler,
              bus: deps.bus,
            })(...args)
          : err(new DomainError('UPSTREAM_ERROR', 'La ingesta no está disponible')),
      adminRemoveProfile: makeAdminRemoveProfile({
        reader: a.profiles,
        writer: a.profiles,
        requests: a.removals,
        bus: deps.bus,
        now,
      }),
      adminRemoveFictitious: makeAdminRemoveFictitious({
        reader: a.profiles,
        writer: a.profiles,
        snapshots,
        purgeHandle: deps.purgeHandle ?? (async () => undefined),
      }),
      adminAssignProfile: makeAdminAssignProfile({
        reader: a.profiles,
        writer: a.profiles,
        accounts: a.accounts,
        assembler,
        bus: deps.bus,
      }),
      adminApifyUsage: makeAdminApifyUsage({
        usage:
          deps.apifyUsage ??
          (async () => ({ ingestionsThisMonth: 0, usageUsd: null, limitUsd: null })),
        now,
      }),
      adminListRemovals: makeAdminListRemovals({
        requests: a.removals,
        reader: a.profiles,
        assembler,
      }),
      adminReviewRemoval: makeAdminReviewRemoval({
        requests: a.removals,
        reader: a.profiles,
        writer: a.profiles,
        assembler,
        bus: deps.bus,
        now,
      }),
      getProfile: makeGetProfile({
        profiles: a.profiles,
        assembler,
        onDemand: deps.ingester && {
          ingester: deps.ingester,
          writer: a.profiles,
          bus: deps.bus,
          limiter: createWindowLimiter({
            limit: ON_DEMAND_INGESTS_PER_HOUR,
            windowMs: HOUR_MS,
            now,
          }),
        },
      }),
      updateDeclared: makeUpdateDeclared({
        reader: a.profiles,
        writer: a.profiles,
        assembler,
        bus: deps.bus,
      }),
      getMediaKit: makeGetMediaKit({ reader: a.profiles, assembler }),
      setMediaKitVisibility: makeSetMediaKitVisibility({ reader: a.profiles, writer: a.profiles }),
      putServices: makePutServices({ reader: a.profiles, services: a.services }),
      requestRemoval: makeRequestRemoval({
        reader: a.profiles,
        writer: a.profiles,
        requests: a.removals,
        bus: deps.bus,
        now,
      }),
    }),
  };
}
