import { DomainError } from '../../../../../shared/errors';
import { fixtureSocial } from '@sponcer/contracts/fixtures';
import type {
  NotificationRepository,
  StoredNotification,
} from '../../../application/ports/out/notification-repository';

/** Repositorio en memoria sembrado desde `contracts/fixtures`. */
export function createMockNotificationRepository(): NotificationRepository {
  const byId = new Map<string, StoredNotification>(
    fixtureSocial.notifications.map((n) => [n.id, n]),
  );
  return {
    add: async (n) => {
      if (byId.has(n.id)) throw new DomainError('CONFLICT', 'Ya existe un registro con esos datos');
      byId.set(n.id, n);
    },
    exists: async (userId, kind, payload) =>
      [...byId.values()].some(
        (n) =>
          n.userId === userId &&
          n.kind === kind &&
          Object.entries(payload).every(([k, v]) => n.payload[k] === v),
      ),
    deleteByActorProfile: async (profileId) => {
      for (const [id, n] of byId) if (n.payload.profileId === profileId) byId.delete(id);
    },
    findById: async (id) => byId.get(id) ?? null,
    async listByUser(userId, offset, limit) {
      const mine = [...byId.values()]
        .filter((n) => n.userId === userId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return { items: mine.slice(offset, offset + limit), total: mine.length };
    },
    async markRead(id, at) {
      const n = byId.get(id);
      if (!n) return null;
      const updated = { ...n, readAt: at };
      byId.set(id, updated);
      return updated;
    },
  };
}
