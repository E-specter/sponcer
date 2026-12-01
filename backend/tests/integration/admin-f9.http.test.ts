import { describe, expect, it } from 'vitest';
import { api } from '@sponcer/contracts';
import { demoInfluencer, demoUser, fixtureProfiles } from '@sponcer/contracts/fixtures';
import {
  buildTestApp,
  call,
  demoBrand,
  expectError,
  expectMatchesContract,
  OTHER_USER,
  profilePath,
  STATUS,
  UNKNOWN_UUID,
} from '../support/app';

/** Auditoría F9 (ADR-010): contrato de los 6 endpoints de activos, rol coherente y privacidad del correo del dueño. */
const ENV = { ADMIN_EMAILS: demoUser.email };
const path = (p: string, id: string) => p.replace(':profileId', id);
const idOf = (handle: string) => fixtureProfiles.find((p) => p.snapshot.handle === handle)!.id;
const UNOWNED_BRAND = fixtureProfiles.find((p) => p.role === 'brand' && !p.ownerUserId)!;
const UNOWNED_CREATOR = fixtureProfiles.find((p) => p.role === 'creator' && !p.ownerUserId)!;
const PAGE = 5;

describe('admin · activos (F9)', () => {
  it('las respuestas cumplen el contrato y no traen campos de más', async () => {
    const t = await buildTestApp(undefined, ENV);
    const list = await call(
      t.app,
      'get',
      `${api.adminListProfiles.path}?limit=${PAGE}`,
      demoUser.id,
    );
    expectMatchesContract(api.adminListProfiles, list.body);
    const usage = await call(t.app, 'get', api.adminApifyUsage.path, demoUser.id);
    expectMatchesContract(api.adminApifyUsage, usage.body);
    const refreshed = await call(
      t.app,
      'post',
      path(api.adminRefreshProfile.path, UNOWNED_CREATOR.id),
      demoUser.id,
    );
    expectMatchesContract(api.adminRefreshProfile, refreshed.body);
    const assigned = await call(
      t.app,
      'post',
      path(api.adminAssignProfile.path, UNOWNED_CREATOR.id),
      demoUser.id,
      { email: demoInfluencer.email },
    );
    expectMatchesContract(api.adminAssignProfile, assigned.body);
    const removed = await call(
      t.app,
      'post',
      path(api.adminRemoveProfile.path, UNOWNED_BRAND.id),
      demoUser.id,
      { reason: 'pedido del titular' },
    );
    expectMatchesContract(api.adminRemoveProfile, removed.body);
    const all = await call(t.app, 'post', api.adminRemoveFictitious.path, demoUser.id);
    expectMatchesContract(api.adminRemoveFictitious, all.body);
  });

  it('asignar a una cuenta Influencer vuelve creador al perfil y borra lo declarado de la marca', async () => {
    const t = await buildTestApp(undefined, ENV);
    const res = await call(
      t.app,
      'post',
      path(api.adminAssignProfile.path, UNOWNED_BRAND.id),
      demoUser.id,
      { email: demoInfluencer.email.toUpperCase() },
    );
    expect(res.status).toBe(STATUS.OK);
    expect(res.body).toMatchObject({ role: 'creator', status: 'verified' });
    const detail = await call(
      t.app,
      'get',
      profilePath(UNOWNED_BRAND.snapshot.handle),
      demoInfluencer.id,
    );
    expect(detail.body).toMatchObject({ role: 'creator', simulatedClaim: true, declared: null });
    expect(detail.body.isOwner).toBe(true);
  });

  it('ficha y tarjetas llevan simulatedClaim; el correo del dueño no sale por ningún endpoint no admin', async () => {
    const t = await buildTestApp(undefined, ENV);
    await call(t.app, 'post', path(api.adminAssignProfile.path, UNOWNED_CREATOR.id), demoUser.id, {
      email: OTHER_USER.email,
    });
    const handle = UNOWNED_CREATOR.snapshot.handle;
    const detail = await call(t.app, 'get', profilePath(handle), demoInfluencer.id);
    expect(detail.body.simulatedClaim).toBe(true);
    const feed = await call(
      t.app,
      'get',
      `${api.feed.path}?profileId=${demoBrand.id}&limit=50`,
      demoUser.id,
    );
    const card = (feed.body.items as Array<{ card: { handle: string; simulatedClaim?: boolean } }>)
      .map((i) => i.card)
      .find((c) => c.handle === handle);
    expect(card?.simulatedClaim).toBe(true);
    const others = (
      feed.body.items as Array<{ card: { handle: string; simulatedClaim?: boolean } }>
    )
      .map((i) => i.card)
      .filter((c) => c.handle !== handle);
    expect(others.every((c) => !c.simulatedClaim)).toBe(true);
    const leaked = [
      detail.body,
      feed.body,
      (await call(t.app, 'get', api.me.path, demoUser.id)).body,
    ];
    leaked.forEach((b) => expect(JSON.stringify(b)).not.toContain(OTHER_USER.email));
    // Solo el listado de administradores lo trae.
    const admin = await call(
      t.app,
      'get',
      `${api.adminListProfiles.path}?q=${handle}`,
      demoUser.id,
    );
    expect(admin.body.items[0]).toMatchObject({
      ownerEmail: OTHER_USER.email,
      simulatedClaim: true,
    });
  });

  it('validación en el borde: correo inválido, perfil inexistente y ficha retirada', async () => {
    const t = await buildTestApp(undefined, ENV);
    const assign = (id: string, email: string) =>
      call(t.app, 'post', path(api.adminAssignProfile.path, id), demoUser.id, { email });
    expectError(
      await assign(UNOWNED_CREATOR.id, 'no-es-correo'),
      STATUS.BAD_REQUEST,
      'VALIDATION_ERROR',
    );
    expectError(await assign(UNKNOWN_UUID, demoInfluencer.email), STATUS.NOT_FOUND, 'NOT_FOUND');
    const bad = await call(
      t.app,
      'post',
      path(api.adminRemoveProfile.path, UNOWNED_CREATOR.id),
      demoUser.id,
      { reason: '' },
    );
    expectError(bad, STATUS.BAD_REQUEST, 'VALIDATION_ERROR');
    await call(t.app, 'post', path(api.adminRemoveProfile.path, UNOWNED_CREATOR.id), demoUser.id, {
      reason: 'pedido del titular',
    });
    expectError(
      await assign(UNOWNED_CREATOR.id, demoInfluencer.email),
      STATUS.FORBIDDEN,
      'FORBIDDEN',
    );
    const bogus = await call(t.app, 'get', `${api.adminListProfiles.path}?cursor=%%%`, demoUser.id);
    expect(bogus.status).toBe(STATUS.BAD_REQUEST);
    expect(idOf(UNOWNED_CREATOR.snapshot.handle)).toBe(UNOWNED_CREATOR.id);
  });
});
