import type { AdminProfileRow, ProfileSource } from '@sponcer/contracts';
import { decodeCursor, encodeCursor } from '../../../../shared/cursor';
import { DomainError } from '../../../../shared/errors';
import type { EventBus } from '../../../../shared/events/event-bus';
import { logger } from '../../../../shared/logger';
import { err, ok } from '../../../../shared/result';
import { isRemoved, toSummary, type Profile } from '../../domain/profile';
import type { ProfileAssembler } from '../profile-assembler';
import type {
  AdminApifyUsage,
  AdminAssignProfile,
  AdminListProfiles,
  AdminRefreshProfile,
  AdminRemoveFictitious,
  AdminRemoveProfile,
} from '../ports/in/profile-use-cases';
import type { AccountDirectory } from '../ports/out/account-directory';
import type { ClassificationReader } from '../ports/out/classification-reader';
import type { OnDemandIngester } from '../ports/out/on-demand-ingester';
import type { ProfileReader } from '../ports/out/profile-reader';
import type { ProfileDeleter, ProfileWriter } from '../ports/out/profile-writer';
import type { RemovalRequestStore } from '../ports/out/removal-request-store';
import type { SnapshotReader } from '../ports/out/snapshot-reader';

const audit = (admin: string, action: string, target: string) =>
  logger.info('admin.action', { admin, action, target });

const notFound = () => err(new DomainError('NOT_FOUND', 'Perfil no encontrado'));

/** Real = último snapshot de Apify; ficticio = fixtures/mock. Sin snapshot no se asume ficticio (no se borra por error). */
const sourceOf = (snap: { source: 'mock' | 'apify' } | null): ProfileSource =>
  snap?.source === 'mock' ? 'ficticio' : 'real';

export const makeAdminListProfiles =
  (d: {
    reader: ProfileReader;
    snapshots: SnapshotReader;
    classifications: ClassificationReader;
    accounts: AccountDirectory;
  }): AdminListProfiles =>
  async (q) => {
    const parsed = decodeCursor(q.cursor);
    if (!parsed.ok) return parsed;
    const needle = q.q?.toLowerCase();
    const rows = await Promise.all(
      (await d.reader.listAll())
        .filter((p) => !isRemoved(p))
        .map(async (p) => ({ p, snap: await d.snapshots.getByHandle(p.handle) })),
    );
    const filtered = rows
      .filter(({ p }) => !q.role || p.role === q.role)
      .filter(({ p }) => q.owned === undefined || (p.ownerUserId !== null) === q.owned)
      .filter(({ snap }) => !q.source || sourceOf(snap) === q.source)
      .filter(
        ({ p, snap }) =>
          !needle ||
          p.handle.includes(needle) ||
          (snap?.fullName ?? '').toLowerCase().includes(needle),
      )
      .sort((a, b) => a.p.handle.localeCompare(b.p.handle));
    const offset = parsed.value;
    const pageRows = filtered.slice(offset, offset + q.limit);
    const emails = await d.accounts.emailsOf(
      pageRows.flatMap(({ p }) => (p.ownerUserId ? [p.ownerUserId] : [])),
    );
    const items: AdminProfileRow[] = await Promise.all(
      pageRows.map(async ({ p, snap }) => ({
        profile: toSummary(p, snap),
        source: sourceOf(snap),
        ownerEmail: (p.ownerUserId && emails.get(p.ownerUserId)) || null,
        simulatedClaim: p.simulatedClaim ?? false,
        niches: (await d.classifications.getByProfileId(p.id))?.niches.map((n) => n.niche) ?? [],
        followers: snap?.followers ?? 0,
        postsStored: snap?.posts.length ?? 0,
        fetchedAt: snap?.fetchedAt ?? null,
      })),
    );
    const next = offset + items.length;
    return ok({ items, nextCursor: next < filtered.length ? encodeCursor(next) : null });
  };

/** Reingesta real (ignora la caché de 24 h; respeta filtros y lista ARCO dentro de ingestion). Los errores llegan tal cual al admin. */
export const makeAdminRefreshProfile =
  (d: {
    reader: ProfileReader;
    ingester: OnDemandIngester;
    assembler: ProfileAssembler;
    bus: EventBus;
  }): AdminRefreshProfile =>
  async (adminEmail, profileId) => {
    const profile = await d.reader.findById(profileId);
    if (!profile) return notFound();
    if (isRemoved(profile)) return err(new DomainError('FORBIDDEN', 'Ficha retirada'));
    // `ProfileIngested` (publicado por ingestion) dispara la reclasificación.
    // Una pública no profesional (ficha aprobada por revisión manual, ADR-011) se guarda y reclasifica igual.
    const ingested = await d.ingester.ingest(profile.handle, {
      force: true,
      reviewNonProfessional: true,
    });
    if (!ingested.ok) return ingested;
    if (ingested.value.review) {
      if (!d.ingester.storeSnapshot)
        return err(new DomainError('UPSTREAM_ERROR', 'La ingesta no está disponible'));
      const { snapshotId } = await d.ingester.storeSnapshot(ingested.value.review);
      d.bus.publish({ type: 'ProfileIngested', igHandle: profile.handle, snapshotId });
    }
    audit(adminEmail, 'refresh-profile', profile.handle);
    return ok(await d.assembler.detail(profile, null));
  };

/** Igual que una exclusión ARCO aprobada: ficha retirada + `ProfileRemoved` (bloquea el handle y borra datos). */
export const makeAdminRemoveProfile =
  (d: {
    reader: ProfileReader;
    writer: ProfileWriter;
    requests: RemovalRequestStore;
    bus: EventBus;
    now: () => Date;
  }): AdminRemoveProfile =>
  async (adminEmail, profileId, reason) => {
    const profile = await d.reader.findById(profileId);
    if (!profile) return notFound();
    if (isRemoved(profile)) return err(new DomainError('CONFLICT', 'La ficha ya está retirada'));
    await d.requests.add({
      handle: profile.handle,
      email: adminEmail,
      reason,
      createdAt: d.now(),
      status: 'applied',
    });
    await d.writer.save({ ...profile, status: 'removed' });
    d.bus.publish({ type: 'ProfileRemoved', profileId: profile.id, igHandle: profile.handle });
    audit(adminEmail, 'remove-profile', profile.handle);
    return ok({ removed: 1 });
  };

/** Borra las fichas ficticias (con o sin dueño) y, por cascada, sus matches, chats, cotizaciones, campañas, visitas e interacciones. No bloquea sus handles. */
export const makeAdminRemoveFictitious =
  (d: {
    reader: ProfileReader;
    writer: ProfileDeleter;
    snapshots: SnapshotReader;
    purgeHandle: (handle: string) => Promise<void>;
  }): AdminRemoveFictitious =>
  async (adminEmail) => {
    const live = (await d.reader.listAll()).filter((p) => !isRemoved(p));
    const sources = await Promise.all(live.map((p) => d.snapshots.getByHandle(p.handle)));
    const fictitious = live.filter((_, i) => sourceOf(sources[i] ?? null) === 'ficticio');
    await d.writer.deleteMany(fictitious.map((p) => p.id));
    await Promise.all(fictitious.map((p) => d.purgeHandle(p.handle)));
    audit(adminEmail, 'remove-fictitious', String(fictitious.length));
    return ok({ removed: fictitious.length });
  };

/** Asignación simulada de demo (ADR-010): sin verificar al titular; queda marcada `simulatedClaim`. */
export const makeAdminAssignProfile =
  (d: {
    reader: ProfileReader;
    writer: ProfileWriter;
    accounts: AccountDirectory;
    assembler: ProfileAssembler;
    bus: EventBus;
  }): AdminAssignProfile =>
  async (adminEmail, profileId, ownerEmail) => {
    const profile = await d.reader.findById(profileId);
    if (!profile) return notFound();
    if (isRemoved(profile)) return err(new DomainError('FORBIDDEN', 'Ficha retirada'));
    if (profile.ownerUserId) return err(new DomainError('CONFLICT', 'El perfil ya tiene dueño'));
    const account = await d.accounts.findByEmail(ownerEmail);
    if (!account) return err(new DomainError('NOT_FOUND', 'No existe una cuenta con ese correo'));
    if (!account.kind)
      return err(new DomainError('VALIDATION_ERROR', 'La cuenta aún no completó su registro'));
    // Empresa -> marca (ligada a su empresa); Influencer -> creador. Si cambia el rol, lo declarado del otro rol no vale.
    const role = account.kind === 'company' ? 'brand' : 'creator';
    const assigned: Profile = {
      ...profile,
      role,
      declared: role === profile.role ? profile.declared : null,
      status: 'verified',
      ownerUserId: account.userId,
      companyId: role === 'brand' ? account.companyId : null,
      simulatedClaim: true,
    };
    if (!(await d.writer.save(assigned)))
      return err(new DomainError('FORBIDDEN', 'Ficha retirada'));
    if (role !== profile.role)
      d.bus.publish({ type: 'ProfileDeclaredDataChanged', profileId: profile.id });
    audit(adminEmail, 'assign-profile', `${profile.handle} -> ${account.email}`);
    return ok(await d.assembler.summary(assigned));
  };

export const makeAdminApifyUsage =
  (d: {
    usage: () => Promise<{
      ingestionsThisMonth: number;
      usageUsd: number | null;
      limitUsd: number | null;
    }>;
    now: () => Date;
  }): AdminApifyUsage =>
  async () =>
    ok({ ...(await d.usage()), checkedAt: d.now().toISOString() });
