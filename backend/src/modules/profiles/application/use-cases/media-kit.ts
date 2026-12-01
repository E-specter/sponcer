import { DomainError } from '../../../../shared/errors';
import { err, ok } from '../../../../shared/result';
import { isRemoved } from '../../domain/profile';
import type { GetMediaKit, SetMediaKitVisibility } from '../ports/in/profile-use-cases';
import type { ProfileAssembler } from '../profile-assembler';
import type { ProfileReader } from '../ports/out/profile-reader';
import type { ProfileWriter } from '../ports/out/profile-writer';
import { loadOwnedProfile } from './load-owned-profile';

const notFound = () => err(new DomainError('NOT_FOUND', 'Media kit no encontrado'));

export const makeSetMediaKitVisibility =
  (d: { reader: ProfileReader; writer: ProfileWriter }): SetMediaKitVisibility =>
  async (userId, profileId, isPublic) => {
    const owned = await loadOwnedProfile(d.reader, profileId, userId);
    if (!owned.ok) return owned;
    if (owned.value.role !== 'creator')
      return err(new DomainError('VALIDATION_ERROR', 'Solo los influencers tienen media kit'));
    if (!(await d.writer.save({ ...owned.value, mediaKitPublic: isPublic })))
      return err(new DomainError('NOT_FOUND', 'Perfil no encontrado'));
    return ok({ public: isPublic });
  };

/** Solo datos públicos de Instagram y lo declarado: sin correo ni documentos. */
export const makeGetMediaKit =
  (d: { reader: ProfileReader; assembler: ProfileAssembler }): GetMediaKit =>
  async (handle) => {
    const p = await d.reader.findByHandle(handle);
    if (!p || isRemoved(p) || p.role !== 'creator' || !p.mediaKitPublic) return notFound();
    const [card, detail] = await Promise.all([d.assembler.card(p), d.assembler.detail(p, null)]);
    const { ingested, services } = detail;
    const { followers, postsCount, isVerified, externalUrl, fetchedAt } = ingested;
    return ok({
      card,
      ingested: { followers, postsCount, isVerified, externalUrl, fetchedAt },
      services,
      updatedAt: fetchedAt,
    });
  };
