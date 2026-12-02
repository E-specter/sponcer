import { expect, test } from '@playwright/test';
import { newCreator } from './support/actors';
import { E2E_ADMIN_EMAIL } from './support/env';
import { loginAs } from './support/session';
import { newAdmin } from './support/removals';
import { visit } from './support/ui';
import { admin, createWorld, uniqueTag } from './support/world';

// Auditoría F10 (ADR-011): carga masiva con revisión manual, decisión del admin y motivos del rechazo, contra el
// backend real con ingestion MOCK (no gasta Apify): `personal.*` = pública no profesional, `privada.*` = privada.
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const FEED_TRIES = 30;
const FEED_POLL_MS = 500;
const FIRST = 0;
const SECOND = FIRST + 1;
const THIRD = SECOND + 1;
const FOURTH = THIRD + 1;
const world = createWorld();
const tag = uniqueTag();
const handleOf = (kind: string) => `${kind}.e2e.${tag}`;

test.afterAll(async () => {
  await world.cleanup();
  await admin.from('ingestion_reviews').delete().like('ig_handle', `%.e2e.${tag}`);
  await admin.from('ig_snapshots').delete().like('ig_handle', `%.e2e.${tag}`);
  await admin.from('profiles').delete().like('ig_handle', `%.e2e.${tag}`);
});

test('F10-1 carga masiva: no profesional a revisión, privada rechazada; el admin aprueba y rechaza', async ({
  page,
  context,
  browser,
}) => {
  const { user: adminUser, recognized } = await newAdmin(world);
  test.skip(!recognized, `El backend no tiene ${E2E_ADMIN_EMAIL} en ADMIN_EMAILS`);
  const [a, b, priv] = [handleOf('personal.a'), handleOf('personal.b'), handleOf('privada')];
  await loginAs(context, adminUser);
  await visit(page, '/admin/perfiles');
  await page.getByLabel('Lista de cuentas').fill(`@${a}, influencer\n@${b}\n@${priv}`);
  await page.getByRole('button', { name: 'Cargar cuentas' }).click();
  await expect(page.getByText('3 de 3 procesadas')).toBeVisible();
  await expect(page.getByText('0 cargadas · 2 en revisión · 1 rechazadas')).toBeVisible();
  const results = page.locator('#bulk-title ~ div ul').getByRole('listitem');
  await expect(results.nth(FIRST)).toContainText('En revisión');
  await expect(results.nth(SECOND)).toContainText('En revisión');
  await expect(results.nth(THIRD)).toContainText('Cuenta privada');
  expect((await admin.from('profiles').select('id').in('ig_handle', [a, b, priv])).data).toEqual(
    [],
  );

  // La cola: datos de la cuenta a la vista; aprobar A como marca (el rol pedido era influencer) y rechazar B.
  await visit(page, '/admin/revision');
  const card = (h: string) => page.getByRole('article').filter({ hasText: `@${h}` });
  const cardA = card(a);
  const cardB = card(b);
  await expect(cardA).toContainText('Cuenta no profesional');
  await expect(cardA).toContainText('rol pedido: influencer');
  await cardA.getByRole('button', { name: 'Aprobar como marca' }).click();
  await expect(cardA).toContainText('sin otra consulta a Instagram');
  await cardA.getByRole('button', { name: 'Sí, aprobar' }).click();
  await expect(page.getByText(`@${a} aprobada como marca.`)).toBeVisible();
  await cardB.getByRole('button', { name: 'Rechazar' }).click();
  await cardB.getByRole('button', { name: 'Sí, rechazar' }).click();
  await expect(page.getByText(`@${b} rechazada.`)).toBeVisible();
  expect((await admin.from('profiles').select('role, status').eq('ig_handle', a)).data).toEqual([
    { role: 'brand', status: 'unclaimed' },
  ]);
  expect((await admin.from('profiles').select('id').eq('ig_handle', b)).data).toEqual([]);
  await page.getByLabel('Estado').selectOption('approved');
  await expect(card(a)).toBeVisible();

  // Una influencer ve la marca aprobada en su feed (se clasifica tras aprobar) y la ficha pública responde.
  const creator = await newCreator(world);
  const feed = async () => {
    const res = await creator.api.call<{ items: Array<{ card: { handle: string } }> }>(
      'GET',
      `/api/v1/feed?profileId=${creator.profileId}&limit=50`,
    );
    return res.body.items?.some((i) => i.card.handle === a) ?? false;
  };
  await expect
    .poll(feed, { intervals: [FEED_POLL_MS], timeout: FEED_TRIES * FEED_POLL_MS })
    .toBe(true);
  const other = await browser.newContext();
  await loginAs(other, creator.user);
  const p2 = await other.newPage();
  await visit(p2, `/perfil/${a}`);
  await expect(p2.getByRole('heading', { level: 1 })).toBeVisible();

  // La búsqueda pública de una no profesional sigue sin crear ficha ni revisión.
  const stranger = handleOf('personal.publica');
  const res = await p2.goto(`/perfil/${stranger}`);
  expect(res?.status()).toBe(HTTP_NOT_FOUND);
  expect((await admin.from('profiles').select('id').eq('ig_handle', stranger)).data).toEqual([]);
  expect(
    (await admin.from('ingestion_reviews').select('id').eq('ig_handle', stranger)).data,
  ).toEqual([]);
  await other.close();
});

test('F10-2 un usuario normal no entra a /admin/revision ni a su API', async ({ browser }) => {
  const viewer = await newCreator(world);
  const ctx = await browser.newContext();
  await loginAs(ctx, viewer.user);
  const page = await ctx.newPage();
  const res = await page.goto('/admin/revision');
  expect(res?.status()).toBe(HTTP_NOT_FOUND);
  const api = await viewer.api.call('GET', '/api/v1/admin/reviews');
  expect(api.status).toBe(HTTP_FORBIDDEN);
  await ctx.close();
});

test('F10-3 motivos del rechazo en la carga masiva según details.reason', async ({
  page,
  context,
}) => {
  const { user: adminUser, recognized } = await newAdmin(world);
  test.skip(!recognized, `El backend no tiene ${E2E_ADMIN_EMAIL} en ADMIN_EMAILS`);
  await loginAs(context, adminUser);
  await visit(page, '/admin/perfiles');
  // Respuestas con la forma que emite el backend (verificadas en backend/tests/integration/admin-reviews.audit).
  const replies: Record<string, { status: number; code: string; details?: unknown }> = {
    bloq: { status: HTTP_FORBIDDEN, code: 'FORBIDDEN', details: { reason: 'blocked' } },
    priv: { status: HTTP_FORBIDDEN, code: 'FORBIDDEN', details: { reason: 'private' } },
    nopro: { status: HTTP_FORBIDDEN, code: 'FORBIDDEN', details: { reason: 'not_professional' } },
    nada: { status: HTTP_NOT_FOUND, code: 'NOT_FOUND' },
  };
  await page.route('**/bff/adminAddProfile', async (route) => {
    const { body } = route.request().postDataJSON() as { body: { handle: string } };
    const { handle } = body;
    const reply = replies[handle.split('.')[0]!]!;
    await route.fulfill({
      status: reply.status,
      contentType: 'application/json',
      body: JSON.stringify({
        error: { code: reply.code, message: 'texto que no se usa', details: reply.details },
      }),
    });
  });
  await page.getByLabel('Lista de cuentas').fill('@bloq.x\n@priv.x\n@nopro.x\n@nada.x');
  await page.getByRole('button', { name: 'Cargar cuentas' }).click();
  await expect(page.getByText('4 de 4 procesadas')).toBeVisible();
  const items = page.locator('#bulk-title ~ div ul').getByRole('listitem');
  await expect(items.nth(FIRST)).toContainText('Excluida (pedido ARCO)');
  await expect(items.nth(SECOND)).toContainText('Cuenta privada');
  await expect(items.nth(THIRD)).toContainText('No es cuenta profesional');
  await expect(items.nth(FOURTH)).toContainText('No existe en Instagram');
});
