import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BRAND, CLAIM_CODE_REGEX } from '@sponcer/contracts';
import { generateClaimCode } from '../../src/modules/auth/domain/claim';

/** Auditoría F10 (ADR-011): la marca sale de BRAND y los identificadores visibles la siguen. */
const FRONTEND_SRC = join(import.meta.dirname, '..', '..', '..', 'frontend', 'src');
const DRAWS = 200;
// Capitalizado y sin el "@sponcer/" de los paquetes: es el nombre visible, no un identificador interno.
// Acepta "Bienvenido a Sponcer"; rechaza "@sponcer/contracts" y "sponcerMock".
// Probar: https://regex101.com/?regex=%28%3F%3C%21%40%29%5CbSponcer%5Cb&testString=Bienvenido+a+Sponcer&flavor=javascript
const VISIBLE_NAME = /(?<!@)\bSponcer\b/;
const SOURCE_FILE = /\.(astro|tsx?|css|md)$/;

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

describe('F10 · marca centralizada', () => {
  it('el código de la bio usa BRAND.claimPrefix y cumple CLAIM_CODE_REGEX', () => {
    const codes = Array.from({ length: DRAWS }, () =>
      generateClaimCode((max) => Math.floor(Math.random() * max)),
    );
    codes.forEach((c) => {
      expect(c.startsWith(`${BRAND.claimPrefix}-`)).toBe(true);
      expect(CLAIM_CODE_REGEX.test(c)).toBe(true);
    });
    expect(CLAIM_CODE_REGEX.test(`${BRAND.claimPrefix}-K0M2QX`)).toBe(false);
  });

  it('el frontend no tiene el nombre de la plataforma escrito a mano (usa BRAND.name)', () => {
    const offenders = walk(FRONTEND_SRC)
      .filter((f) => SOURCE_FILE.test(f))
      .filter((f) => VISIBLE_NAME.test(readFileSync(f, 'utf8')))
      .map((f) => f.replace(FRONTEND_SRC, 'frontend/src'));
    expect(offenders).toEqual([]);
  });
});
