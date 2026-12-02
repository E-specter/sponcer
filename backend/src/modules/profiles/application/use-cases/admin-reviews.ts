import { randomUUID } from 'node:crypto';
import type { ReviewItem } from '@sponcer/contracts';
import { decodeCursor, encodeCursor } from '../../../../shared/cursor';
import { DomainError } from '../../../../shared/errors';
import type { EventBus } from '../../../../shared/events/event-bus';
import { logger } from '../../../../shared/logger';
import { err, ok } from '../../../../shared/result';
import type { Profile } from '../../domain/profile';
import type { AdminDecideReview, AdminListReviews } from '../ports/in/profile-use-cases';
import type { OnDemandIngester } from '../ports/out/on-demand-ingester';
import type { ProfileReader } from '../ports/out/profile-reader';
import type { ProfileWriter } from '../ports/out/profile-writer';
import type { ReviewStore, StoredReview } from '../ports/out/review-store';
import type { ProfileAssembler } from '../profile-assembler';

const toItem = (r: StoredReview): ReviewItem => ({
  id: r.id,
  handle: r.handle,
  role: r.role,
  reason: 'not_professional',
  status: r.status,
  snapshot: r.snapshot,
  requestedBy: r.requestedBy,
  decidedBy: r.decidedBy,
  createdAt: r.createdAt.toISOString(),
  decidedAt: r.decidedAt?.toISOString() ?? null,
});

/** La autorización (solo administradores) la aplica el borde HTTP antes de llamar a estos casos de uso. */
export const makeAdminListReviews =
  (d: { reviews: ReviewStore }): AdminListReviews =>
  async (q) => {
    const offset = decodeCursor(q.cursor);
    if (!offset.ok) return offset;
    const { items, total } = await d.reviews.list({
      status: q.status,
      offset: offset.value,
      limit: q.limit,
    });
    const next = offset.value + items.length;
    return ok({ items: items.map(toItem), nextCursor: next < total ? encodeCursor(next) : null });
  };

/**
 * Aprobar crea la ficha previa con el rol elegido desde el snapshot guardado (sin llamar a Apify) y dispara la
 * clasificación; rechazar solo marca. La decisión se reserva primero (atómica): nadie la decide dos veces.
 */
export const makeAdminDecideReview =
  (d: {
    reviews: ReviewStore;
    profiles: ProfileReader;
    writer: ProfileWriter;
    ingester: OnDemandIngester;
    assembler: ProfileAssembler;
    bus: EventBus;
    now: () => Date;
    newId?: () => string;
  }): AdminDecideReview =>
  async (adminEmail, reviewId, req) => {
    const review = await d.reviews.findById(reviewId);
    if (!review) return err(new DomainError('NOT_FOUND', 'Revisión no encontrada'));
    if (review.status !== 'pending')
      return err(new DomainError('CONFLICT', 'La revisión ya fue decidida'));
    const approve = req.decision === 'approve';
    if (approve) {
      if (await d.profiles.findByHandle(review.handle))
        return err(new DomainError('CONFLICT', 'Ya existe una ficha para ese handle'));
      if (!d.ingester.storeSnapshot)
        return err(new DomainError('UPSTREAM_ERROR', 'La ingesta no está disponible'));
      if (await d.ingester.isBlocked?.(review.handle))
        return err(
          new DomainError('FORBIDDEN', 'Cuenta excluida (pedido ARCO)', { reason: 'blocked' }),
        );
    }
    const claimed = await d.reviews.decide(reviewId, {
      status: approve ? 'approved' : 'rejected',
      by: adminEmail,
      at: d.now(),
    });
    if (!claimed) return err(new DomainError('CONFLICT', 'La revisión ya fue decidida'));

    let created: Profile | null = null;
    if (req.decision === 'approve' && d.ingester.storeSnapshot) {
      // Si la creación falla a medias, la revisión vuelve a `pending` y el admin puede reintentar.
      const profile: Profile = {
        id: (d.newId ?? randomUUID)(),
        handle: review.handle,
        role: req.role,
        status: 'unclaimed',
        ownerUserId: null,
        declared: null,
      };
      const { snapshotId } = await d.ingester
        .storeSnapshot(review.snapshot)
        .then(async (s) => {
          await d.writer.save(profile);
          return s;
        })
        .catch(async (e: unknown) => {
          await d.reviews.reopen(reviewId);
          throw e;
        });
      created = profile;
      // Con la ficha ya creada: `ProfileIngested` de ingestion llegaría antes y classification lo ignoraría.
      d.bus.publish({ type: 'ProfileIngested', igHandle: review.handle, snapshotId });
    }
    logger.info('admin.action', {
      admin: adminEmail,
      action: approve ? 'approve-review' : 'reject-review',
      target: review.handle,
    });
    const decided = (await d.reviews.findById(reviewId)) as StoredReview;
    return ok({
      review: toItem(decided),
      profile: created ? await d.assembler.summary(created) : null,
    });
  };
