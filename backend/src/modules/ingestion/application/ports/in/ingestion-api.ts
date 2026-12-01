import type { IgProfileSnapshot } from '@sponcer/contracts';
import type { DomainError } from '../../../../../shared/errors';
import type { Result } from '../../../../../shared/result';

export interface LiveBio {
  biography: string;
  isPrivate: boolean;
  isBusiness: boolean;
}

export interface IngestResult {
  snapshotId: string;
  snapshot: IgProfileSnapshot;
  /** `true` si se sirvió el snapshot guardado (< 24 h) sin llamar al proveedor. */
  cached: boolean;
}

/** API pública del slice para auth, profiles y classification. */
export interface IngestionApi {
  /** `force`: ignora el snapshot reciente y vuelve a pedirlo al proveedor (actualización manual del admin). */
  ingestProfile(
    handle: string,
    opts?: { force?: boolean },
  ): Promise<Result<IngestResult, DomainError>>;
  /** Lectura en vivo sin caché ni persistencia (ADR-002). Compatible con `LiveBioReader.read` de auth. */
  fetchLiveBio(handle: string): Promise<Result<LiveBio, DomainError>>;
  getLatestSnapshot(handle: string): Promise<IgProfileSnapshot | null>;
  /** Borra snapshots y fotos del handle SIN bloquearlo (datos ficticios; la exclusión ARCO usa `ProfileRemoved`). */
  purgeHandle(handle: string): Promise<void>;
  /** Ingestas reales (Apify) del mes y crédito consumido; los USD son null si Apify no responde. */
  getApifyUsage(): Promise<{
    ingestionsThisMonth: number;
    usageUsd: number | null;
    limitUsd: number | null;
  }>;
}
