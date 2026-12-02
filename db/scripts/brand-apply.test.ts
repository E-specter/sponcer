import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BRAND } from '@sponcer/contracts';
import { applyConfig, renderTemplates } from './brand-apply';

const read = (p: string) => readFileSync(new URL(`../supabase/${p}`, import.meta.url), 'utf8');

describe('brand:apply', () => {
  it('con la marca actual reproduce las plantillas y la config del repo (idempotente)', () => {
    Object.entries(renderTemplates(BRAND)).forEach(([file, content]) =>
      expect(content).toBe(read(`templates/${file}`)),
    );
    const config = read('config.jsonc');
    expect(applyConfig(config, BRAND)).toBe(config);
  });

  it('un nombre nuevo llega al cuerpo, al asunto y al remitente', () => {
    const brand = { name: 'Nuevo' };
    expect(renderTemplates(brand)['invite.html']).toContain('Te invitaron a Nuevo');
    const out = applyConfig(read('config.jsonc'), brand);
    expect(out).toContain('"subject": "Confirma tu correo en Nuevo"');
    expect(out).toContain('"sender_name": "Nuevo"');
    expect(applyConfig(out, brand)).toBe(out);
  });
});
