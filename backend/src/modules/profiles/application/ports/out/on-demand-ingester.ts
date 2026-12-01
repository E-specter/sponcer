import type { DomainError } from '../../../../../shared/errors';
import type { Result } from '../../../../../shared/result';

/** Ingesta bajo demanda de un handle desconocido (RF-01). En integración se conecta a `IngestionApi.ingestProfile`. */
export interface OnDemandIngester {
  /** `force`: ignora el snapshot reciente (actualización manual del admin). */
  ingest(
    handle: string,
    opts?: { force?: boolean },
  ): Promise<Result<{ snapshotId: string }, DomainError>>;
}
