// Regenera las plantillas de correo y los asunto/remitente de config.jsonc desde BRAND (ADR-011).
// Uso: npm run brand:apply (raíz). Idempotente. Si el nombre es largo, ejecuta después `npm run format`.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BRAND } from '@sponcer/contracts';

const SUPABASE_DIR = new URL('../supabase/', import.meta.url);

type Kind = 'invite' | 'magic_link' | 'confirmation';
const COPY = (
  b: string,
): Record<
  Kind,
  { subject: string; title: string; text: string; cta: string; type: string; file: string }
> => ({
  invite: {
    subject: `Te invitaron a ${b}`,
    title: `Te invitaron a ${b}`,
    text: `Un administrador te dio acceso a ${b}. Acepta la invitación para entrar.`,
    cta: 'Aceptar invitación',
    type: 'invite',
    file: 'invite.html',
  },
  magic_link: {
    subject: `Tu enlace de acceso a ${b}`,
    title: 'Tu enlace de acceso',
    text: `Usa este enlace para entrar a ${b}. Caduca en una hora y sirve una sola vez.`,
    cta: `Entrar a ${b}`,
    type: 'email',
    file: 'magic_link.html',
  },
  confirmation: {
    subject: `Confirma tu correo en ${b}`,
    title: 'Confirma tu correo',
    text: `Confirma tu correo para activar tu cuenta de ${b}.`,
    cta: 'Confirmar correo',
    type: 'email',
    file: 'confirmation.html',
  },
});

const html = (name: string, c: ReturnType<typeof COPY>[Kind]) => `<!doctype html>
<html lang="es">
  <body
    style="
      margin: 0;
      padding: 24px;
      background: #f6f6f4;
      font-family: Arial, Helvetica, sans-serif;
      color: #1a1a1a;
    "
  >
    <table
      role="presentation"
      width="100%"
      style="
        max-width: 480px;
        margin: 0 auto;
        background: #ffffff;
        border-radius: 8px;
        padding: 32px;
      "
    >
      <tr>
        <td>
          <p style="margin: 0 0 24px; font-size: 20px; font-weight: bold">${name}</p>
          <h1 style="margin: 0 0 12px; font-size: 18px">${c.title}</h1>
          <p style="margin: 0 0 24px; font-size: 15px; line-height: 1.5">
            ${c.text}
          </p>
          <p style="margin: 0 0 24px">
            <a
              href="{{ if .RedirectTo }}{{ .RedirectTo }}{{ else }}{{ .SiteURL }}/auth/callback{{ end }}?token_hash={{ .TokenHash }}&type=${c.type}"
              style="
                display: inline-block;
                padding: 12px 20px;
                background: #1a1a1a;
                color: #ffffff;
                text-decoration: none;
                border-radius: 6px;
                font-size: 15px;
              "
              >${c.cta}</a
            >
          </p>
          <p style="margin: 0; font-size: 12px; color: #6b6b6b">
            Si no esperabas este correo, puedes ignorarlo.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>
`;

/** Plantillas por nombre de archivo. */
export const renderTemplates = (brand: { name: string }): Record<string, string> =>
  Object.fromEntries(Object.values(COPY(brand.name)).map((c) => [c.file, html(brand.name, c)]));

/** Reescribe `sender_name` y los `subject` de las plantillas; el resto del archivo queda intacto. */
export function applyConfig(config: string, brand: { name: string }): string {
  const copy = COPY(brand.name);
  // Coincide: `"sender_name": "Sponcer"` (cambia el valor). No coincide: `// "sender_name": "Admin"` (comentado).
  // Probar: https://regex101.com/?regex=%28%22sender_name%22%3A%5Cs*%29%22%5B%5E%22%5D*%22&testString=%22sender_name%22%3A+%22Sponcer%22&flavor=javascript
  const SENDER = /^(\s*"sender_name":\s*)"[^"]*"/m;
  const named = config.replace(SENDER, `$1${JSON.stringify(brand.name)}`);
  const subjectOf = (kind: Kind) => {
    // Coincide: `"invite": { "subject": "x"` (solo el asunto de esa plantilla). No coincide: `"invite": { "content_path"`.
    // Probar: https://regex101.com/?regex=%28%22invite%22%3A%5Cs*%5C%7B%5Cs*%22subject%22%3A%5Cs*%29%22%5B%5E%22%5D*%22&testString=%22invite%22%3A+%7B+%22subject%22%3A+%22x%22&flavor=javascript
    return new RegExp(String.raw`("${kind}":\s*\{\s*"subject":\s*)"[^"]*"`);
  };
  return (Object.keys(copy) as Kind[]).reduce(
    (out, kind) => out.replace(subjectOf(kind), `$1${JSON.stringify(copy[kind].subject)}`),
    named,
  );
}

function main() {
  Object.entries(renderTemplates(BRAND)).forEach(([file, content]) =>
    writeFileSync(new URL(`templates/${file}`, SUPABASE_DIR), content),
  );
  const configPath = fileURLToPath(new URL('config.jsonc', SUPABASE_DIR));
  writeFileSync(configPath, applyConfig(readFileSync(configPath, 'utf8'), BRAND));
  console.log(`Marca aplicada: ${BRAND.name}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
