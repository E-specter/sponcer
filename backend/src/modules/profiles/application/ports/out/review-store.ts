import type { IgProfileSnapshot, ProfileRole, ReviewStatus } from '@sponcer/contracts';

/** Cuenta pública no profesional guardada con su snapshot para decisión manual (ADR-011). */
export interface StoredReview {
  id: string;
  handle: string;
  role: ProfileRole;
  status: ReviewStatus;
  snapshot: IgProfileSnapshot;
  requestedBy: string;
  decidedBy: string | null;
  createdAt: Date;
  decidedAt: Date | null;
}

export interface ReviewStore {
  /** Crea una revisión pendiente; CONFLICT si ya hay otra pendiente para el handle. */
  addPending(r: {
    handle: string;
    role: ProfileRole;
    snapshot: IgProfileSnapshot;
    requestedBy: string;
    createdAt: Date;
  }): Promise<StoredReview>;
  findPendingByHandle(handle: string): Promise<StoredReview | null>;
  findById(id: string): Promise<StoredReview | null>;
  /** Más reciente primero. */
  list(q: {
    status: ReviewStatus;
    offset: number;
    limit: number;
  }): Promise<{ items: StoredReview[]; total: number }>;
  /** Decisión atómica: solo si sigue `pending`. `false` si ya estaba decidida (o no existe). */
  decide(
    id: string,
    d: { status: 'approved' | 'rejected'; by: string; at: Date },
  ): Promise<boolean>;
  /** Devuelve a `pending` una revisión reservada cuya aprobación falló a medias (reintentable). */
  reopen(id: string): Promise<void>;
  /** ARCO: borra todas las revisiones (con su snapshot) de un handle. */
  deleteByHandle(handle: string): Promise<void>;
}
