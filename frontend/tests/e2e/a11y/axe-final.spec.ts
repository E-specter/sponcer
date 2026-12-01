import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { newBrand, newCreator, type Actor } from '../support/actors';
import { loginAs } from '../support/session';
import { visit } from '../support/ui';
import { createWorld } from '../support/world';

// Accesibilidad de los complementos finales (WCAG 2.1 AA, 1440 y 414 px): media kit público (publicado y 404),
// interruptor del media kit en el panel, métricas de campañas y sugeridos de la campaña.
const world = createWorld();
test.afterAll(() => world.cleanup());

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const VIEWPORTS = [
  { name: '1440', width: 1440, height: 900 },
  { name: '414', width: 414, height: 896 },
] as const;
const FIREFOX_AXE_CRASH = 'Firefox se cuelga con axe en /campanas (F5-O-6)';

async function violationsOf(page: Page): Promise<string[]> {
  await page.waitForLoadState('networkidle');
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  return violations.map(
    (v) =>
      `${v.id} [${v.impact}] ${v.nodes.map((n) => n.target.join(' ')).join(' | ')} -> ${v.help}`,
  );
}

let brand: Actor;
let creator: Actor;
let campaignId = '';
test.beforeAll(async () => {
  [brand, creator] = [await newBrand(world), await newCreator(world)];
  campaignId = (await brand.api.createCampaign(brand.profileId, 'Campaña axe final')).id;
  await brand.api.createQuote(brand.profileId, creator.profileId, undefined, 'Cotización axe');
  const on = await creator.api.call('POST', `/api/v1/profiles/${creator.profileId}/media-kit`, {
    public: true,
  });
  expect(on.status).toBe(200);
});

VIEWPORTS.forEach(({ name, width, height }) => {
  test.describe(`axe final @${name}`, () => {
    test.use({ viewport: { width, height } });

    test('media kit público (sin sesión) y su 404', async ({ page }) => {
      await page.goto(`/mediakit/${creator.handle}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await violationsOf(page), 'media kit').toEqual([]);
      await page.goto('/mediakit/no.existe.zz');
      await expect(page.getByRole('heading', { name: 'Media kit no disponible' })).toBeVisible();
      expect(await violationsOf(page), '404').toEqual([]);
    });

    test('Mi panel con el interruptor del media kit abierto', async ({ page, context }) => {
      await loginAs(context, creator.user, 'creator');
      await visit(page, '/panel');
      await page.getByText('Media kit público').click();
      await expect(page.getByRole('switch', { name: /Publicar mi media kit/ })).toBeChecked();
      expect(await violationsOf(page)).toEqual([]);
    });

    test('métricas de campañas y sugeridos', async ({ page, context, browserName }) => {
      test.skip(browserName === 'firefox', FIREFOX_AXE_CRASH);
      await loginAs(context, brand.user, 'brand');
      await visit(page, '/campanas');
      await page.getByRole('tab', { name: 'Métricas' }).click();
      await expect(page.getByRole('heading', { name: 'Totales de tus campañas' })).toBeVisible();
      expect(await violationsOf(page), 'métricas').toEqual([]);
      await visit(page, `/campanas/${campaignId}`);
      expect(await violationsOf(page), 'detalle con sugeridos').toEqual([]);
    });
  });
});
