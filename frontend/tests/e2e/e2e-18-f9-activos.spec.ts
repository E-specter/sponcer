import { expect, test } from '@playwright/test';
import { newBrand, newCreator } from './support/actors';
import { apiAs } from './support/api';
import { E2E_ADMIN_EMAIL } from './support/env';
import { loginAs, sessionFor } from './support/session';
import { newAdmin } from './support/removals';
import { visit } from './support/ui';
import { admin, createWorld } from './support/world';

// Auditoría F9 (ADR-010): panel de activos contra el backend real con ingestion MOCK (no gasta Apify).
// Carga masiva (nuevo / ya existe / handle no válido), asignación simulada y su etiqueta, sin filtrar el correo del dueño.
const SIMULATED = 'Simulación de demo · no verificado por el titular';
const HTTP_FORBIDDEN = 403;
const [FIRST, SECOND, THIRD] = [0, 1, 2];
const world = createWorld();
test.afterAll(() => world.cleanup());

test('F9-1 carga masiva + asignación simulada: etiqueta en la ficha, correo del dueño solo para el admin', async ({
  page,
  context,
  browser,
}) => {
  const { user: adminUser, recognized } = await newAdmin(world);
  test.skip(!recognized, `El backend no tiene ${E2E_ADMIN_EMAIL} en ADMIN_EMAILS`);
  const company = await newBrand(world);
  const handle = world.newHandle();
  await loginAs(context, adminUser);
  await visit(page, '/admin/perfiles');

  // Carga masiva: uno nuevo, uno que ya existe y uno con formato inválido (sin tocar al proveedor).
  await page
    .getByLabel('Lista de cuentas')
    .fill(`@${handle}, marca\n@${company.handle}\n@con-guion!`);
  await page.getByRole('button', { name: 'Cargar cuentas' }).click();
  await expect(page.getByText('3 de 3 procesadas')).toBeVisible();
  const results = page.locator('#bulk-title ~ div ul');
  await expect(results.getByRole('listitem').nth(FIRST)).toContainText('Cargado');
  await expect(results.getByRole('listitem').nth(SECOND)).toContainText('Ya existe');
  await expect(results.getByRole('listitem').nth(THIRD)).toContainText('Handle no válido');

  // Inventario: el perfil nuevo es ficticio (snapshot mock), sin dueño; se asigna a la cuenta Empresa.
  await page.getByLabel('Buscar').fill(handle);
  const row = page.getByRole('row', { name: new RegExp(handle.replaceAll('.', '\\.')) });
  await expect(row).toContainText('Ficticio');
  await expect(row).toContainText('Sin dueño');
  await row.getByRole('button', { name: `Asignar @${handle} a una cuenta demo` }).click();
  await expect(page.getByText(SIMULATED).first()).toBeVisible();
  await page.getByLabel('Correo de la cuenta demo').fill(company.user.email);
  await page
    .getByRole('group', { name: 'Asignar a cuenta demo' })
    .getByRole('button', { name: 'Asignar' })
    .click();
  await expect(page.getByText('(simulación)')).toBeVisible();
  await expect(row).toContainText(company.user.email);
  await expect(row).toContainText('Simulación');
  expect(
    (await admin.from('profiles').select('simulated_claim, status').eq('ig_handle', handle)).data,
  ).toEqual([{ simulated_claim: true, status: 'verified' }]);

  // Otro usuario (Influencer) ve la etiqueta en la ficha y no el correo del dueño.
  const viewer = await newCreator(world);
  const other = await browser.newContext();
  await loginAs(other, viewer.user);
  const p2 = await other.newPage();
  await visit(p2, `/perfil/${handle}`);
  await expect(p2.getByText(SIMULATED)).toBeVisible();
  expect(await p2.content()).not.toContain(company.user.email);

  // El feed del influencer: si la tarjeta aparece, lleva simulatedClaim; y en ningún caso el correo.
  const api = apiAs((await sessionFor(viewer.user)).accessToken);
  const feed = await api.call<{
    items: Array<{ card: { handle: string; simulatedClaim?: boolean } }>;
  }>('GET', `/api/v1/feed?profileId=${viewer.profileId}&limit=50`);
  expect(JSON.stringify(feed.body)).not.toContain(company.user.email);
  const card = feed.body.items?.find((i) => i.card.handle === handle);
  if (card) expect(card.card.simulatedClaim).toBe(true);

  // Un no admin recibe 403 en los 6 endpoints.
  const denied = await Promise.all([
    api.call('GET', '/api/v1/admin/profiles'),
    api.call('POST', `/api/v1/admin/profiles/${company.profileId}/refresh`),
    api.call('POST', `/api/v1/admin/profiles/${company.profileId}/remove`, { reason: 'xx' }),
    api.call('POST', '/api/v1/admin/profiles/remove-fictitious'),
    api.call('POST', `/api/v1/admin/profiles/${company.profileId}/assign`, {
      email: viewer.user.email,
    }),
    api.call('GET', '/api/v1/admin/apify-usage'),
  ]);
  expect(denied.map((d) => d.status)).toEqual(denied.map(() => HTTP_FORBIDDEN));
  await other.close();
});
