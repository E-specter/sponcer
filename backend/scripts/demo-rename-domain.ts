// Cambia el dominio del email de las cuentas demo (auth.users) sin recargar la base. Idempotente.
// Uso: npm run demo:rename-domain -- --from boostup.local --to nuevo.local
import { parseArgs } from 'node:util';

const EXIT_ERROR = 1;
const PAGE_SIZE = 1000;

const fail = (msg: string): never => {
  console.error(`demo:rename-domain: ${msg}`);
  return process.exit(EXIT_ERROR);
};
const need = (name: string): string => process.env[name] ?? fail(`falta ${name} en backend/.env`);

const { values } = parseArgs({ options: { from: { type: 'string' }, to: { type: 'string' } } });
const from = values.from ?? fail('falta --from <dominio-anterior>');
const to = values.to ?? fail('falta --to <dominio-nuevo>');
if (from === to) fail('--from y --to son iguales');

const baseUrl = need('SUPABASE_URL');
const serviceKey = need('SUPABASE_SERVICE_ROLE_KEY');
const headers = {
  apikey: serviceKey,
  Authorization: `Bearer ${serviceKey}`,
  'Content-Type': 'application/json',
};

type AdminUser = { id: string; email?: string };
const listRes = await fetch(`${baseUrl}/auth/v1/admin/users?per_page=${PAGE_SIZE}`, { headers });
if (!listRes.ok) fail(`no se pudo listar usuarios (HTTP ${listRes.status})`);
const { users } = (await listRes.json()) as { users: AdminUser[] };

const old = users.filter((u) => u.email?.endsWith(`@${from}`));
const taken = new Set(users.map((u) => u.email));
if (old.length === 0) console.log(`no hay usuarios @${from}: nada que cambiar (idempotente)`);

const results = await Promise.all(
  old.map(async (u) => {
    const email = `${u.email!.slice(0, -from.length)}${to}`;
    // Si ya existe el destino, se omite para no pisar otra cuenta.
    if (taken.has(email)) return { from: u.email, email, state: 'omitida: ya existe' };
    const res = await fetch(`${baseUrl}/auth/v1/admin/users/${u.id}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ email, email_confirm: true }),
    });
    return { from: u.email, email, state: res.ok ? 'ok' : `FALLO HTTP ${res.status}` };
  }),
);
results.forEach((r) => console.log(`${r.state.padEnd(4)} ${r.from} -> ${r.email}`));
if (results.some((r) => r.state.startsWith('FALLO'))) process.exit(EXIT_ERROR);
console.log(`${results.filter((r) => r.state === 'ok').length} cuentas renombradas`);
