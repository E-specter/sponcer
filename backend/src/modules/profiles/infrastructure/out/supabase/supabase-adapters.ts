import type { SupabaseClient } from '@supabase/supabase-js';
import type { IgProfileSnapshot, ProfileRole, ReviewStatus, Service } from '@sponcer/contracts';
import { unwrap } from '../../../../../shared/supabase/unwrap';
import type { ClaimOutcome, ProfileClaimer } from '../../../application/ports/out/profile-claimer';
import type { ProfileReader } from '../../../application/ports/out/profile-reader';
import type { ProfileDeleter, ProfileWriter } from '../../../application/ports/out/profile-writer';
import type {
  RemovalRequestStore,
  RemovalStatus,
  StoredRemovalRequest,
} from '../../../application/ports/out/removal-request-store';
import type { ReviewStore, StoredReview } from '../../../application/ports/out/review-store';
import type { ServiceRepository } from '../../../application/ports/out/service-repository';
import {
  profileFromRow,
  profileToRow,
  serviceFromRow,
  type ProfileRow,
  type ServiceRow,
} from './mappers';

export function createSupabaseProfileRepository(
  supabase: SupabaseClient,
  now: () => Date = () => new Date(),
): ProfileReader & ProfileWriter & ProfileDeleter {
  const table = () => supabase.from('profiles');
  return {
    async findById(id) {
      const row = unwrap(await table().select('*').eq('id', id).maybeSingle<ProfileRow>());
      return row ? profileFromRow(row) : null;
    },
    async findByHandle(handle) {
      const row = unwrap(
        await table().select('*').eq('ig_handle', handle).maybeSingle<ProfileRow>(),
      );
      return row ? profileFromRow(row) : null;
    },
    async listByOwner(userId) {
      return unwrap(
        await table().select('*').eq('owner_user_id', userId).returns<ProfileRow[]>(),
      ).map(profileFromRow);
    },
    async listByRole(role) {
      return unwrap(await table().select('*').eq('role', role).returns<ProfileRow[]>()).map(
        profileFromRow,
      );
    },
    async listAll() {
      return unwrap(await table().select('*').returns<ProfileRow[]>()).map(profileFromRow);
    },
    async deleteMany(ids) {
      if (!ids.length) return;
      unwrap(await table().delete().in('id', ids));
      // Misma operación: las notificaciones que apuntaban a lo borrado (perfiles, matches, cotizaciones) se van con ello.
      unwrap(await supabase.rpc('purge_orphan_notifications'));
    },
    // Nunca pisa una ficha `removed` (lost update): el update es condicional y, si no actualizó nada, solo inserta
    // cuando la fila no existe. Devuelve false si la ficha ya estaba retirada y se pedía otra cosa.
    async save(profile) {
      const { id, ...fields } = profileToRow(profile, now());
      const updated = unwrap(
        await table().update(fields).eq('id', id).neq('status', 'removed').select('id'),
      );
      if (updated.length) return true;
      const existing = unwrap(
        await table().select('status').eq('id', id).maybeSingle<{ status: string }>(),
      );
      if (existing) return profile.status === 'removed';
      unwrap(await table().insert({ id, ...fields }));
      return true;
    },
  };
}

export function createSupabaseServiceRepository(supabase: SupabaseClient): ServiceRepository {
  const list = async (profileId: string) =>
    unwrap(
      await supabase
        .from('creator_services')
        .select('*')
        .eq('profile_id', profileId)
        .order('position')
        .order('created_at')
        .order('id')
        .returns<ServiceRow[]>(),
    ).map(serviceFromRow);
  return {
    list,
    async findById(serviceId) {
      const row = unwrap(
        await supabase
          .from('creator_services')
          .select('*')
          .eq('id', serviceId)
          .maybeSingle<ServiceRow>(),
      );
      return row ? { service: serviceFromRow(row), profileId: row.profile_id } : null;
    },
    // RPC transaccional: conserva ids de filas idénticas; si una fila a borrar tiene cotizaciones -> 409 y nada cambia.
    async replace(profileId, services) {
      const rows = unwrap(
        await supabase.rpc('replace_creator_services', {
          p_profile_id: profileId,
          p_services: services,
        }),
        { onForeignKey: 'No se puede quitar un servicio que tiene cotizaciones' },
      );
      return rows as Service[];
    },
  };
}

interface RemovalRow {
  id: string;
  ig_handle: string;
  email: string;
  reason: string | null;
  status: RemovalStatus;
  created_at: string;
  reviewed_at: string | null;
  review_note: string | null;
}

export const removalFromRow = (r: RemovalRow): StoredRemovalRequest => ({
  id: r.id,
  handle: r.ig_handle,
  email: r.email,
  reason: r.reason,
  status: r.status,
  createdAt: new Date(r.created_at),
  reviewedAt: r.reviewed_at ? new Date(r.reviewed_at) : null,
  reviewNote: r.review_note,
});

export const createSupabaseRemovalStore = (supabase: SupabaseClient): RemovalRequestStore => ({
  async add(r) {
    unwrap(
      await supabase.from('profile_removal_requests').insert({
        ig_handle: r.handle,
        email: r.email,
        reason: r.reason ?? null,
        created_at: r.createdAt.toISOString(),
        status: r.status ?? 'pending',
      }),
    );
  },
  async list(q) {
    let query = supabase.from('profile_removal_requests').select('*', { count: 'exact' });
    if (q.status) query = query.eq('status', q.status);
    const res = await query
      .order('created_at', { ascending: false })
      .order('id')
      .range(q.offset, q.offset + q.limit - 1)
      .returns<RemovalRow[]>();
    return { items: unwrap(res).map(removalFromRow), total: res.count ?? 0 };
  },
  async findById(id) {
    const row = unwrap(
      await supabase
        .from('profile_removal_requests')
        .select('*')
        .eq('id', id)
        .maybeSingle<RemovalRow>(),
    );
    return row ? removalFromRow(row) : null;
  },
  async review(id, r) {
    const rows = unwrap(
      await supabase
        .from('profile_removal_requests')
        .update({
          status: r.status,
          reviewed_at: r.at.toISOString(),
          reviewed_by: r.by,
          review_note: r.note ?? null,
        })
        .eq('id', id)
        .eq('status', 'pending')
        .select('id'),
    );
    return rows.length > 0;
  },
});

export const createSupabaseProfileClaimer = (supabase: SupabaseClient): ProfileClaimer => ({
  async claim(handle, userId, role: ProfileRole) {
    const r = unwrap(
      await supabase.rpc('claim_profile', { p_handle: handle, p_user_id: userId, p_role: role }),
    ) as {
      status: ClaimOutcome['status'];
      profile_id?: string;
    };
    return r.status === 'claimed'
      ? { status: 'claimed', profileId: r.profile_id as string }
      : { status: r.status };
  },
});

interface ReviewRow {
  id: string;
  ig_handle: string;
  role: ProfileRole;
  status: ReviewStatus;
  snapshot: IgProfileSnapshot;
  requested_by: string;
  decided_by: string | null;
  created_at: string;
  decided_at: string | null;
}

const reviewFromRow = (r: ReviewRow): StoredReview => ({
  id: r.id,
  handle: r.ig_handle,
  role: r.role,
  status: r.status,
  snapshot: r.snapshot,
  requestedBy: r.requested_by,
  decidedBy: r.decided_by,
  createdAt: new Date(r.created_at),
  decidedAt: r.decided_at ? new Date(r.decided_at) : null,
});

export const createSupabaseReviewStore = (supabase: SupabaseClient): ReviewStore => {
  const table = () => supabase.from('ingestion_reviews');
  return {
    async addPending(r) {
      const row = unwrap(
        await table()
          .insert({
            ig_handle: r.handle,
            role: r.role,
            snapshot: r.snapshot,
            requested_by: r.requestedBy,
            created_at: r.createdAt.toISOString(),
          })
          .select('*')
          .single<ReviewRow>(),
      );
      return reviewFromRow(row);
    },
    async findPendingByHandle(handle) {
      const row = unwrap(
        await table()
          .select('*')
          .eq('ig_handle', handle)
          .eq('status', 'pending')
          .maybeSingle<ReviewRow>(),
      );
      return row ? reviewFromRow(row) : null;
    },
    async findById(id) {
      const row = unwrap(await table().select('*').eq('id', id).maybeSingle<ReviewRow>());
      return row ? reviewFromRow(row) : null;
    },
    async list(q) {
      const res = await table()
        .select('*', { count: 'exact' })
        .eq('status', q.status)
        .order('created_at', { ascending: false })
        .order('id')
        .range(q.offset, q.offset + q.limit - 1)
        .returns<ReviewRow[]>();
      return { items: unwrap(res).map(reviewFromRow), total: res.count ?? 0 };
    },
    async decide(id, d) {
      const rows = unwrap(
        await table()
          .update({ status: d.status, decided_by: d.by, decided_at: d.at.toISOString() })
          .eq('id', id)
          .eq('status', 'pending')
          .select('id'),
      );
      return rows.length > 0;
    },
    async reopen(id) {
      unwrap(
        await table()
          .update({ status: 'pending', decided_by: null, decided_at: null })
          .eq('id', id)
          .select('id'),
      );
    },
    async deleteByHandle(handle) {
      unwrap(await table().delete().eq('ig_handle', handle).select('id'));
    },
  };
};
