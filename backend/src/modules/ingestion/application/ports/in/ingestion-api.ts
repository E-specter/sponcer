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
  /** ADR-011: cuenta pública no profesional devuelta SIN guardar (solo con `reviewNonProfessional`); `snapshotId` va vacío. */
  needsReview?: true;
}

/** API pública del slice para auth, profiles y classification. */
export interface IngestionApi {
  /** `force`: ignora el snapshot reciente y vuelve a pedirlo al proveedor (actualización manual del admin). */
  ingestProfile(
    handle: string,
    opts?: { force?: boolean; reviewNonProfessional?: boolean },
  ): Promise<Result<IngestResult, DomainError>>;
  /** ADR-011: guarda un snapshot ya obtenido (aprobación manual); copia la foto a Storage si la URL aún sirve. Sin evento. */
  storeSnapshot(snapshot: IgProfileSnapshot): Promise<{ snapshotId: string }>;
  /** `true` si el handle está en la lista de bloqueo (exclusión ARCO). */
  isBlocked(handle: string): Promise<boolean>;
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
