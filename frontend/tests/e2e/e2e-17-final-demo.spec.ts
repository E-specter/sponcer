import { expect, test, type Page } from '@playwright/test';
import { newBrand, newCreator } from './support/actors';
import { loginAs } from './support/session';
import { openBell, visit, waitHydrated } from './support/ui';
import { admin, createWorld } from './support/world';

// Auditoría final: la ruta de docs/08-despliegue/guion-demo.md en modo http contra el backend real, con las cuentas
// demo sembradas (solo lectura: no acepta ni cotiza, así el seed queda como estaba) y el media kit público.
// La sesión demo se obtiene con enlace mágico del admin (como el resto de E2E), así no depende de DEMO_PASSWORD.
const HTTP_OK = 200;
const USERS_PAGE_SIZE = 1000;
const HTTP_NOT_FOUND = 404;
const EXPECTED_ACCEPTANCE = '67 %'; // Verano 2027: 2 ganadas de 3 decididas
const world = createWorld();
test.afterAll(() => world.cleanup());

/** Sesión real de la cuenta demo sembrada (enlace mágico generado por el admin; no toca su contraseña). */
async function demoLogin(page: Page, email: string): Promise<void> {
  const list = await admin.auth.admin.listUsers({ perPage: USERS_PAGE_SIZE });
  const user = list.data.users.find((u) => u.email === email);
  if (!user) throw new Error(`No existe la cuenta demo ${email}`);
  await loginAs(page.context(), { id: user.id, email }, null);
  await visit(page, '/descubrir');
}

test('FIN-1 media kit de @sofi: público sin sesión, sin datos privados; 404 al no publicado o inexistente', async ({
  page,
}) => {
  const ok = await page.goto('/mediakit/sofi.moda.demo');
  expect(ok?.status()).toBe(HTTP_OK);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Servicios y tarifas' })).toBeVisible();
  await expect(page.getByText('Seguidores')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Contactar en Boostup' })).toBeVisible();
  const html = await page.content();
  expect(html).not.toMatch(/@sponcer\.local|owner_?user|DEMO_PASSWORD/i);
  // sin sesión: no hay campana, ni menú de empresa ni panel
  await expect(page.getByRole('button', { name: 'Notificaciones' })).toHaveCount(0);

  for (const handle of ['valeria.fitness.demo', 'andina.snacks.demo', 'no.existe.zz']) {
    const res = await page.goto(`/mediakit/${handle}`);
    expect(res?.status(), handle).toBe(HTTP_NOT_FOUND);
    await expect(page.getByRole('heading', { name: 'Media kit no disponible' })).toBeVisible();
  }
});

test('FIN-2 demo@ (Empresa): campañas, sugeridos y métricas con datos reales del seed', async ({
  page,
}) => {
  await demoLogin(page, 'demo@boostup.local');
  await waitHydrated(page);
  await expect(page.getByRole('article').first()).toBeVisible(); // Descubrir con tarjetas

  await visit(page, '/campanas');
  await expect(page.getByRole('link', { name: 'Verano 2027' }).first()).toBeVisible();
  await page.getByRole('link', { name: 'Verano 2027' }).first().click();
  await waitHydrated(page);
  await expect(page.getByRole('heading', { name: 'Sugeridos para esta campaña' })).toBeVisible();
  const sugeridos = page.locator('.suggest-grid > li');
  expect(await sugeridos.count()).toBeGreaterThan(0);
  // los de cotización abierta en el seed no se sugieren
  const text = (await sugeridos.allInnerTexts()).join(' ');
  for (const open of [
    'lucia.tecnologia.demo',
    'alessandra.emprendimiento.demo',
    'valeria.fitness.demo',
  ])
    expect(text).not.toContain(open);

  await visit(page, '/campanas');
  await page.getByRole('tab', { name: 'Métricas' }).click();
  await expect(page.getByRole('heading', { name: 'Totales de tus campañas' })).toBeVisible();
  const totals = page.getByRole('region', { name: 'Totales de tus campañas' });
  await expect(totals.getByText('Tasa de aceptación')).toBeVisible();
  await expect(totals).toContainText(EXPECTED_ACCEPTANCE);
  await expect(totals).toContainText('Alcance estimado');
  await expect(page.getByRole('heading', { name: 'Verano 2027' })).toBeVisible();
  // nada roto: sin alertas de error en la pantalla
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('FIN-3 demo-influencer@ (@sofi): visibilidad > 0, notificaciones sin leer, cotización de Rumbo y media kit publicado', async ({
  page,
}) => {
  await demoLogin(page, 'demo-influencer@boostup.local');
  await visit(page, '/visibilidad');
  const summary = page.getByRole('group', { name: 'Resumen' });
  await expect(summary).toBeVisible();
  const read = async (label: string) => {
    const t = await summary
      .getByText(label)
      .locator('xpath=ancestor::*[self::div or self::article][1]')
      .innerText();
    return Number(/(\d+)/.exec(t.replace(label, ''))?.[1] ?? '0');
  };
  await expect.poll(() => read('Visitas a tu ficha')).toBeGreaterThan(0);
  expect(await read('Intereses sin match')).toBeGreaterThan(0);
  expect(await page.locator('.vis-list li').count()).toBeGreaterThan(0);
  await page.getByRole('tab', { name: /inter/i }).first().click();
  await expect(page.locator('.vis-list li').first()).toBeVisible();

  const bell = await openBell(page);
  await expect(bell).not.toContainText('Sin notificaciones');
  await expect(page.getByRole('alert')).toHaveCount(0);

  await visit(page, '/panel/cotizaciones');
  await expect(page.getByText('rumbo.viajes.demo').first()).toBeVisible();

  await visit(page, '/panel');
  await page.getByText('Media kit público').click();
  await expect(page.getByRole('switch', { name: /Publicar mi media kit/ })).toBeChecked();
  await expect(
    page
      .locator('a[href$="/mediakit/sofi.moda.demo"], input[value$="/mediakit/sofi.moda.demo"]')
      .first(),
  ).toBeAttached();
});

test('FIN-4 avisos reales: la visita y el interés de una marca llegan a la campana del influencer con el @handle', async ({
  page,
  context,
}) => {
  const creator = await newCreator(world);
  const brand = await newBrand(world);
  await loginAs(context, creator.user, 'creator');
  // la marca (por API, como lo haría su navegador) visita la ficha y marca interés
  const view = await brand.api.call('POST', `/api/v1/profiles/${creator.profileId}/views`, {
    viewerProfileId: brand.profileId,
  });
  expect(view.status).toBe(HTTP_OK);
  await brand.api.interest(brand.profileId, creator.profileId);
  await visit(page, '/panel');
  const panel = await openBell(page);
  await expect(panel.getByText(`@${brand.handle} visitó tu perfil`)).toBeVisible();
  await expect(panel.getByText(`@${brand.handle} se interesó en tu perfil`)).toBeVisible();
  // tampoco se filtra el correo de la marca ni su id de usuario
  const html = await page.content();
  expect(html).not.toContain(brand.user.email);
  expect(html).not.toContain(brand.user.id);
  // repetir la visita el mismo día no suma otro aviso
  await brand.api.call('POST', `/api/v1/profiles/${creator.profileId}/views`, {
    viewerProfileId: brand.profileId,
  });
  await page.reload();
  await waitHydrated(page);
  const again = await openBell(page);
  await expect(again.getByText(`@${brand.handle} visitó tu perfil`)).toHaveCount(1);
});

// FIN-M3 (defecto abierto): la página SSR no reenvía la IP del visitante al backend (`call` sin `clientIp`), así que todos
// comparten el límite de 60/min del endpoint público y, al pasarse, la página responde 500 a TODOS (no 429).
// `test.fail` pasa mientras el defecto exista; al corregirlo, quitar `test.fail`.
const MEDIA_KIT_BURST = 70;
const WINDOW_MS = 62_000;
test('FIN-M3 un solo cliente no debe poder tumbar el media kit público de los demás', async ({
  request,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Una sola vez: el límite es global y se reinicia por minuto',
  );
  test.fail();
  test.setTimeout(WINDOW_MS + 60_000);
  const statuses = await Promise.all(
    Array.from({ length: MEDIA_KIT_BURST }, (_, i) =>
      request
        .get('/mediakit/sofi.moda.demo', { headers: { 'X-Forwarded-For': `198.51.100.${i + 1}` } })
        .then((r) => r.status()),
    ),
  );
  const other = await request.get('/mediakit/sofi.moda.demo', {
    headers: { 'X-Forwarded-For': '203.0.113.250' },
  });
  const failed = [...statuses, other.status()].filter((s) => s >= 500);
  await new Promise((r) => setTimeout(r, WINDOW_MS)); // deja el contador limpio para el resto
  expect(failed).toEqual([]);
});
