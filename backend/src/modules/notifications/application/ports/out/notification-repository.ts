import type { Notification } from '@sponcer/contracts';

export type StoredNotification = Notification & { userId: string };

export interface NotificationRepository {
  /** Idempotente: un `interest_received` repetido (mismo destinatario, actor y destino) se ignora. */
  add(n: StoredNotification): Promise<void>;
  /** ARCO: borra los avisos cuyo `payload.profileId` es ese perfil (copian su @handle y nombre). */
  deleteByActorProfile(profileId: string): Promise<void>;
  /** ¿Ya hay una notificación de ese tipo para el usuario cuyo payload contiene `payload`? */
  exists(
    userId: string,
    kind: StoredNotification['kind'],
    payload: Record<string, string>,
  ): Promise<boolean>;
  findById(id: string): Promise<StoredNotification | null>;
  /** Más reciente primero. `offset` es la posición ya consumida. */
  listByUser(
    userId: string,
    offset: number,
    limit: number,
  ): Promise<{ items: StoredNotification[]; total: number }>;
  markRead(id: string, at: string): Promise<StoredNotification | null>;
}
