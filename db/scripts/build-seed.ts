// Genera db/supabase/seed.sql desde @sponcer/contracts/fixtures. Uso: npm run seed:build -w db
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CONSENT_VERSION } from '@sponcer/contracts';
import { fixtureProfiles, fixtureSocial, fixtureUsers } from '@sponcer/contracts/fixtures';

const OUT_PATH = fileURLToPath(new URL('../supabase/seed.sql', import.meta.url));
const NIL_UUID = '00000000-0000-0000-0000-000000000000';
const EMAIL_PROVIDER = 'email';
// Fecha de alta de las cuentas Influencer, que no traen una en el fixture.
const SEED_CREATED_AT = '2026-11-10T15:00:00Z';

// Comilla simple de SQL: se duplica dentro del literal.
// Coincide: "Sofi's" (la comilla). No coincide: "Sofi".
// Probar: https://regex101.com/?regex=%27&testString=Sofi%27s&flavor=javascript
const SINGLE_QUOTE = /'/g;

type Sql = string;
const str = (v: string): Sql => `'${v.replace(SINGLE_QUOTE, "''")}'`;
const nullable = <T>(v: T | null | undefined, f: (x: T) => Sql): Sql =>
  v === null || v === undefined ? 'null' : f(v);
const num = (v: number): Sql => String(v);
const json = (v: unknown): Sql => `${str(JSON.stringify(v))}::jsonb`;
const ts = (v: string): Sql => `${str(v)}::timestamptz`;
// Fechas sociales relativas a now(): los fixtures están fechados respecto a REF_NOW y el seed los desplaza a la fecha de carga.
const REF_NOW = Date.parse('2026-12-01T12:00:00Z');
const rel = (v: string): Sql =>
  `now() - interval '${Math.round((REF_NOW - Date.parse(v)) / 1000)} seconds'`;
const uuid = (v: string): Sql => `${str(v)}::uuid`;
const textArray = (v: string[]): Sql => `array[${v.map(str).join(', ')}]::text[]`;

const insert = (table: string, cols: string[], rows: Sql[][]): Sql =>
  rows.length === 0
    ? ''
    : `insert into ${table} (${cols.join(', ')}) values\n${rows.map((r) => `  (${r.join(', ')})`).join(',\n')};\n`;

const users = insert(
  'auth.users',
  [
    'instance_id',
    'id',
    'aud',
    'role',
    'email',
    'encrypted_password',
    'email_confirmed_at',
    'raw_app_meta_data',
    'raw_user_meta_data',
    'created_at',
    'updated_at',
    'confirmation_token',
    'recovery_token',
    'email_change',
    'email_change_token_new',
  ],
  fixtureUsers.map((u) => [
    uuid(NIL_UUID),
    uuid(u.id),
    str('authenticated'),
    str('authenticated'),
    str(u.email),
    str(''),
    'now()',
    json({ provider: EMAIL_PROVIDER, providers: [EMAIL_PROVIDER] }),
    json({ name: u.name }),
    'now()',
    'now()',
    str(''),
    str(''),
    str(''),
    str(''),
  ]),
);

const identities = insert(
  'auth.identities',
  [
    'id',
    'user_id',
    'provider_id',
    'provider',
    'identity_data',
    'created_at',
    'updated_at',
    'last_sign_in_at',
  ],
  fixtureUsers.map((u) => [
    'gen_random_uuid()',
    uuid(u.id),
    str(u.id),
    str(EMAIL_PROVIDER),
    json({ sub: u.id, email: u.email, email_verified: true }),
    'now()',
    'now()',
    'now()',
  ]),
);

const accounts = insert(
  'public.accounts',
  ['user_id', 'account_kind', 'display_name', 'city', 'about', 'created_at'],
  fixtureUsers.map((u) => [
    uuid(u.id),
    str(u.accountKind),
    nullable(u.influencer?.displayName, str),
    nullable(u.influencer?.city, str),
    nullable(u.influencer?.about, str),
    ts(u.company?.createdAt ?? SEED_CREATED_AT),
  ]),
);

const companies = insert(
  'public.companies',
  [
    'id',
    'owner_user_id',
    'person_type',
    'document_type',
    'document_number',
    'legal_name',
    'trade_name',
    'city',
    'created_at',
  ],
  fixtureUsers.flatMap((u) =>
    u.company
      ? [
          [
            uuid(u.company.id),
            uuid(u.id),
            str(u.company.personType),
            str(u.company.documentType),
            str(u.company.documentNumber),
            str(u.company.legalName),
            nullable(u.company.tradeName, str),
            str(u.company.city),
            ts(u.company.createdAt),
          ],
        ]
      : [],
  ),
);

const consents = insert(
  'public.consents',
  ['user_id', 'version', 'terms', 'privacy', 'accepted_at'],
  fixtureUsers.map((u) => [
    uuid(u.id),
    str(CONSENT_VERSION),
    'true',
    'true',
    ts(u.company?.createdAt ?? SEED_CREATED_AT),
  ]),
);

const companyByOwner = new Map(
  fixtureUsers.flatMap((u) => (u.company ? [[u.id, u.company.id]] : [])),
);

const profiles = insert(
  'public.profiles',
  [
    'id',
    'ig_handle',
    'role',
    'status',
    'owner_user_id',
    'company_id',
    'declared',
    'media_kit_public',
  ],
  fixtureProfiles.map((p) => [
    uuid(p.id),
    str(p.snapshot.handle),
    str(p.role),
    str(p.status),
    nullable(p.ownerUserId, uuid),
    // Solo las marcas con dueño cuelgan de su empresa.
    nullable(p.role === 'brand' && p.ownerUserId ? companyByOwner.get(p.ownerUserId) : null, uuid),
    nullable(p.declared, json),
    // La influencer demo publica su media kit para la presentación.
    String(p.snapshot.handle === 'sofi.moda.demo'),
  ]),
);

const campaigns = insert(
  'public.campaigns',
  [
    'id',
    'brand_profile_id',
    'name',
    'kind',
    'description',
    'starts_on',
    'ends_on',
    'budget_pen',
    'target_niches',
    'target_cities',
    'status',
    'created_at',
    'updated_at',
  ],
  fixtureSocial.campaigns.map((c) => [
    uuid(c.id),
    uuid(c.brandProfileId),
    str(c.name),
    str(c.kind),
    nullable(c.description, str),
    str(c.startsOn),
    nullable(c.endsOn, str),
    nullable(c.budgetPen, num),
    textArray(c.targetNiches),
    textArray(c.targetCities),
    str(c.status),
    rel(c.createdAt),
    rel(c.updatedAt),
  ]),
);

const services = insert(
  'public.creator_services',
  ['id', 'profile_id', 'type', 'format', 'price_pen', 'description'],
  fixtureProfiles.flatMap((p) =>
    p.services.map((s) => [
      uuid(s.id),
      uuid(p.id),
      str(s.type),
      str(s.format),
      num(s.pricePen),
      str(s.description),
    ]),
  ),
);

const snapshots = insert(
  'public.ig_snapshots',
  ['ig_handle', 'fetched_at', 'payload', 'source'],
  fixtureProfiles.map((p) => [
    str(p.snapshot.handle),
    ts(p.snapshot.fetchedAt),
    json(p.snapshot),
    str(p.snapshot.source),
  ]),
);

const interactions = insert(
  'public.interactions',
  ['id', 'actor_profile_id', 'target_profile_id', 'kind', 'created_at'],
  fixtureSocial.interactions.map((i) => [
    uuid(i.id),
    uuid(i.actorProfileId),
    uuid(i.targetProfileId),
    str(i.kind),
    rel(i.createdAt),
  ]),
);

const matches = insert(
  'public.matches',
  ['id', 'creator_profile_id', 'brand_profile_id', 'created_at'],
  fixtureSocial.matches.map((m) => [
    uuid(m.id),
    uuid(m.creatorProfileId),
    uuid(m.brandProfileId),
    rel(m.createdAt),
  ]),
);

const messages = insert(
  'public.messages',
  ['id', 'match_id', 'sender_profile_id', 'body', 'created_at'],
  fixtureSocial.messages.map((m) => [
    uuid(m.id),
    uuid(m.matchId),
    uuid(m.senderProfileId),
    str(m.body),
    rel(m.createdAt),
  ]),
);

const quotes = insert(
  'public.quotes',
  [
    'id',
    'campaign_id',
    'service_id',
    'creator_profile_id',
    'requester_profile_id',
    'status',
    'amount_pen',
    'message',
    'created_at',
    'updated_at',
  ],
  fixtureSocial.quotes.map((q) => [
    uuid(q.id),
    uuid(q.campaignId),
    nullable(q.serviceId, uuid),
    uuid(q.creatorProfileId),
    uuid(q.requesterProfileId),
    str(q.status),
    nullable(q.amountPen, num),
    str(q.message),
    rel(q.createdAt),
    rel(q.updatedAt),
  ]),
);

const quoteEvents = insert(
  'public.quote_events',
  ['quote_id', 'from_status', 'to_status', 'actor_profile_id', 'note', 'at'],
  fixtureSocial.quotes.flatMap((q) =>
    q.history.map((e) => [
      uuid(q.id),
      nullable(e.from, str),
      str(e.to),
      uuid(e.actorProfileId),
      nullable(e.note, str),
      rel(e.at),
    ]),
  ),
);

const notifications = insert(
  'public.notifications',
  ['id', 'user_id', 'kind', 'payload', 'read_at', 'created_at'],
  fixtureSocial.notifications.map((n) => [
    uuid(n.id),
    uuid(n.userId),
    str(n.kind),
    json(n.payload),
    nullable(n.readAt, rel),
    rel(n.createdAt),
  ]),
);

// Visitas demo (viewer, visto, días atrás): solo entre tipos opuestos, repartidas en 30 días y varias en los últimos 7.
const handleId = (h: string) => fixtureProfiles.find((p) => p.snapshot.handle === h)!.id;
const VIEWS: [string, string, number][] = [
  ['kallpa.sport.demo', 'sofi.moda.demo', 2],
  ['kallpa.sport.demo', 'sofi.moda.demo', 9],
  ['nube.tech.demo', 'sofi.moda.demo', 5],
  ['nube.tech.demo', 'sofi.moda.demo', 20],
  ['flor.cosmetica.demo', 'sofi.moda.demo', 1],
  ['flor.cosmetica.demo', 'sofi.moda.demo', 12],
  ['pata.feliz.demo', 'sofi.moda.demo', 27],
  ['andina.snacks.demo', 'sofi.moda.demo', 3],
  ['rumbo.viajes.demo', 'sofi.moda.demo', 6],
  ['rumbo.viajes.demo', 'sofi.moda.demo', 15],
  ['valeria.fitness.demo', 'andina.snacks.demo', 1],
  ['camila.gastronomia.demo', 'andina.snacks.demo', 4],
  ['camila.gastronomia.demo', 'andina.snacks.demo', 18],
  ['daniela.musica.demo', 'andina.snacks.demo', 6],
  ['daniela.musica.demo', 'andina.snacks.demo', 22],
  ['micaela.automotriz.demo', 'andina.snacks.demo', 10],
  ['diego.belleza.demo', 'andina.snacks.demo', 2],
  ['lucia.tecnologia.demo', 'andina.snacks.demo', 14],
  ['lucia.tecnologia.demo', 'andina.snacks.demo', 28],
  ['sofi.moda.demo', 'andina.snacks.demo', 3],
  ['sofi.moda.demo', 'rumbo.viajes.demo', 4],
];
const profileViews = insert(
  'public.profile_views',
  ['viewer_profile_id', 'viewed_profile_id', 'viewed_on', 'count', 'last_at'],
  VIEWS.map(([v, t, d]) => [
    uuid(handleId(v)),
    uuid(handleId(t)),
    `(now() - interval '${d} days')::date`,
    num(1 + (d % 3)),
    `now() - interval '${d} days'`,
  ]),
);

const sql = [
  '-- GENERADO por db/scripts/build-seed.ts desde contracts/fixtures. No editar a mano.\n',
  users,
  identities,
  accounts,
  companies,
  consents,
  profiles,
  campaigns,
  services,
  snapshots,
  interactions,
  matches,
  messages,
  quotes,
  quoteEvents,
  notifications,
  profileViews,
].join('\n');

writeFileSync(OUT_PATH, sql);
console.log(`seed.sql escrito en ${OUT_PATH}`);
