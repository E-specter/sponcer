import type { IgProfileSnapshot } from '@sponcer/contracts';
import type { DomainError } from '../../../../../shared/errors';
import type { Result } from '../../../../../shared/result';

/** Ingesta bajo demanda de un handle desconocido (RF-01). En integración se conecta a `IngestionApi.ingestProfile`. */
export interface OnDemandIngester {
  /** `force`: ignora el snapshot reciente (actualización manual del admin). */
  ingest(
    handle: string,
    opts?: { force?: boolean; reviewNonProfessional?: boolean },
  ): Promise<Result<{ snapshotId: string; review?: IgProfileSnapshot }, DomainError>>;
  /** ADR-011: guarda el snapshot de una cuenta aprobada manualmente (la foto va a Storage si la URL aún sirve). */
  /** Lista de bloqueo (exclusión ARCO). Sin él, nada se considera bloqueado. */
  isBlocked?(handle: string): Promise<boolean>;
  storeSnapshot?(snapshot: IgProfileSnapshot): Promise<{ snapshotId: string }>;
}
