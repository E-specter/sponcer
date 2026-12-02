---
responsable: audit
estado: observaciones
ultima_actualizacion: 2026-12-01
---

# Auditoría F9: datos reales para la demo y panel de activos (ADR-010)

**Resultado: observaciones.** Sin bloqueantes para la demo. Hay dos defectos medios (motivo equivocado para un handle inexistente en la carga masiva; media kit público sin la etiqueta de simulación) y varios bajos.

Rama `feat/f9-datos-reales` (`git diff origin/develop...HEAD`, 50 archivos). Sin commits ni `npm install`. Stack de la auditoría: Supabase local (5552x), backend en :3100 y frontend compilado en `frontend/dist-audit` (borrado) en :4421 con `PUBLIC_API_MODE=http` y `PUBLIC_AUTH_MODE=supabase`. No toqué `frontend/dist`, :3000, :4321 ni :4322. No hubo `db reset`, no se llamó a `adminRemoveFictitious` contra esta BD y `@interbank` sigue sin retirar.

## Resumen por área

| # | Área | Resultado |
| --- | --- | --- |
| 1 | Seguridad de los 6 endpoints admin, privacidad del correo, asignación simulada | Correcto |
| 2 | Carga masiva contra el backend real | Un motivo mal mostrado (M1) |
| 3 | `adminRemoveFictitious` | Solo borra lo ficticio; deja notificaciones colgando (B1) |
| 4 | Ficha de @interbank, publicaciones recientes | Correcto; dos detalles de datos (B4) |
| 5 | Rutas, unit, real-db, lint | Verde (dos fallos ajenos a F9 en Playwright) |

## 1. Seguridad y privacidad

Verificado con HTTP real (JWT de Supabase) contra el backend en :3100:

- Los 6 endpoints (`GET /admin/profiles`, `POST .../refresh`, `.../remove`, `.../remove-fictitious`, `.../assign`, `GET /admin/apify-usage`) responden **401 sin sesión** y **403** a `demo@boostup.local` (Empresa) y a `demo-influencer@boostup.local`. Con un administrador responden 200.
- La autorización está en el borde (`profiles.routes.ts`, función `adminOnly`) y usa `adminEmailOf`: un administrador con el correo sin verificar queda como no administrador.
- `ownerEmail` solo existe en `AdminProfileRow`, que solo llega por `GET /admin/profiles`. La ficha, el feed, `me` y el media kit no lo traen (probado en el test de integración y en Playwright; el HTML de la ficha no contiene el correo del dueño).
- Asignación (`makeAdminAssignProfile`): perfil inexistente 404, ya con dueño 409, ficha retirada 403, cuenta sin registro completo 400, correo sin cuenta 404. El rol sale del tipo de cuenta (Empresa a `brand` con su `company_id`; Influencer a `creator`) y, si cambia el rol, lo declarado se pone en `null`. Queda `simulated_claim = true` y `status = verified`. Probado con mock y con la BD real.
- RLS: `profiles` tiene RLS activo y la columna nueva hereda. Con la clave anónima `GET /rest/v1/profiles` devuelve `[]`. Un Influencer autenticado que hace `PATCH simulated_claim=true` sobre su propia ficha actualiza 0 filas (queda en `false`).
- Etiqueta "Simulación de demo · no verificado por el titular": se ve en la ficha (Playwright, un tercer usuario ve la etiqueta) y las tarjetas la reciben (`ProfileCard.simulatedClaim` sale de `assembler.card`, usado por feed, sugeridos y media kit). `FeedCard` y `CampaignQuotePicker` pasan `simulated`. En el inventario del panel aparece como "Simulación". No pude forzar que la tarjeta cayera en un feed concreto en Playwright; el contrato lo cubre el test de integración con mock (la tarjeta del feed trae `simulatedClaim: true` y las demás no).

### Hallazgo M2 (medio): el media kit público no muestra la etiqueta

`frontend/src/pages/mediakit/[handle].astro` renderiza `kit.card` (que trae `simulatedClaim`) sin mostrar `SIMULATED_LABEL`. El guion de la demo publica el media kit de un Influencer. Si Eduard asigna un creador real a `demo-influencer@` y publica su media kit, queda una página pública, sin sesión, con los datos de una persona real y "Contactar en Boostup", sin aviso de simulación. Eso contradice el ADR-010 ("siempre en la ficha y en las tarjetas").

Ajuste: en esa página, junto al encabezado, `{card.simulatedClaim && <Tag tone="tinta">{SIMULATED_LABEL}</Tag>}` (mismo patrón que `perfil/[handle].astro`). Escenario de falla: asignar un creador real, activar el interruptor del media kit, abrir `/mediakit/<handle>` sin sesión.

Tampoco hay etiqueta en `/panel/matches` ni en el chat (ahí se muestra solo `ProfileSummary`). El ADR pide ficha y tarjetas, así que lo dejo como nota.

## 2. Carga masiva contra el backend real

Presupuesto Apify usado: 3 llamadas reales al actor (más una consulta gratuita a `/v2/users/me/limits` para el consumo).

| Caso | Llamada | Respuesta real | Motivo que muestra la UI |
| --- | --- | --- | --- |
| `@interbank` (ya existe) | sin Apify | 409 `CONFLICT` "Ya existe una ficha para ese handle" | "Ya existe" (correcto) |
| `@sponcer.noexiste.qzx7` | Apify #1 | **403 `FORBIDDEN` "Solo se ingieren cuentas públicas y profesionales"** | **"No es cuenta profesional" (incorrecto)** |
| refresh de `@interbank` | Apify #2 | 200, snapshot nuevo (227 985 seguidores, 12 posts) | "actualizado desde Instagram" (correcto) |
| respuesta cruda del inexistente | Apify #3 (volcado) | un ítem `{url, username, error: "not_found", errorDescription: "Profile does not exist"}` | n/a |
| handle con formato inválido | sin Apify | el cliente lo corta antes | "Handle no válido" (correcto) |
| excluido por ARCO | por código y por e2e-15 | 403 "Perfil excluido a pedido del titular" | "Excluida (pedido ARCO)" (correcto) |

No usé una cuenta no profesional real (presupuesto). Comparte código con la privada: ambas dan el mismo 403 con el mismo texto.

### Hallazgo M1 (medio): un handle inexistente se informa como "No es cuenta profesional"

El actor responde con un ítem que trae `username` y `error: "not_found"`. `apify-source.ts` solo trata como no encontrado el caso `items[0]` vacío. Para este ítem, `mapApifyProfile` lo acepta (todos los campos son opcionales) y, como `private` falta, falla cerrado a `isPrivate: true`, `isBusiness: false`. `ingest-profile.ts` lo rechaza con el mensaje fusionado de "privada o no profesional", y `reasonOf` lo convierte en "No es cuenta profesional". En vivo, el handle que más probablemente se escriba mal sale con un motivo falso.

Ajuste exacto (backend), en `fetchProfile` y `fetchLiveBio` de `backend/src/modules/ingestion/infrastructure/out/apify/apify-source.ts`:

```ts
const item = items[0] as { error?: string } | undefined;
if (!item || item.error === 'not_found') return notFound(handle);
```

Con eso el backend responde `NOT_FOUND` "Perfil @x no encontrado" y `reasonOf` ya muestra "No existe en Instagram" (rama `code === 'NOT_FOUND'`). Efecto colateral aceptable: el flujo de reclamo y la ficha bajo demanda ya tratan FORBIDDEN y NOT_FOUND igual hacia el usuario final.

Ajuste en el frontend (`AdminBulkLoad.tsx`, `reasonOf`): el backend no distingue privada de no profesional, así que la rama `msg.includes('privad')` ("Cuenta privada") es código muerto. Reemplazar las dos ramas por una sola: `if (msg.includes('profesional')) return 'Privada o no profesional';`. Con esto el motivo es veraz aunque no se arregle el backend.

El resto de la tabla de `reasonOf` coincide con los códigos reales. Dos mensajes pasan tal cual y son legibles: "Ficha retirada" (FORBIDDEN) y "Falló la ingesta en el proveedor" (UPSTREAM_ERROR).

Test: `backend/tests/contract/ingestion/apify-not-found.test.ts` (`it.fails`, con la respuesta cruda real). Cuando se arregle, quitar `.fails`.

## 3. `adminRemoveFictitious`

Solo borra lo ficticio. Por código: `sourceOf` = `'ficticio'` únicamente si el último snapshot tiene `source = 'mock'`; sin snapshot se trata como real, de modo que no se borra por error. Probado contra la BD real de forma aislada, con perfiles propios `aud_f9_*` (sin tocar los 31 de la demo): un creador y una marca ficticios con servicio, campaña, cotización con `service_id` (FK `RESTRICT`) y match, más una marca real. Resultado: se borran los 2 ficticios y todo lo asociado en cascada (la FK `RESTRICT` no bloquea), la real queda, y se llama a `purgeHandle` solo para los 2 ficticios. En la BD de la demo hay 30 snapshots `mock` y 1 `apify` (`interbank`), así que el botón retirará 30 perfiles y dejará 1.

Qué queda colgando:

- **B1 (bajo): notificaciones.** Hoy hay 10 (3 `message_received`, 5 `quote_status_changed`, 2 `match_created`; 6 sin leer). No se borran. La campana no se rompe (el texto de esos tipos es fijo), pero el contador de no leídas se queda con 6 avisos fantasma y los enlaces `/mensajes/<id>` llevan a la página "Conversación no encontrada" (404 limpio). Los avisos de visibilidad copian el `@handle` ficticio. Sugerencia para antes de la demo: `delete from notifications;` (todas se refieren a datos ficticios). Probado en `admin-remove-fictitious.supabase.test.ts` (segundo caso).
- **B2 (bajo): borrado no atómico.** `deleteMany` va antes de `purgeHandle`; si el segundo falla, la respuesta es 500, los perfiles ya no están y los snapshots e imágenes de esos handles quedan huérfanos (y ya no se pueden reintentar desde el panel). Además `deleteMany` usa `.in('id', ids)` en la URL: con unos cientos de ids superaría el largo de URL. Ninguno ocurre con 30 perfiles.
- Importante para el guion: el borrado no distingue "ficticio" de "creado con ingesta mock". Si el backend se arranca con `ADAPTER_INGESTION=mock` (el `backend/.env` actual lo trae así), las cuentas que se carguen o reclamen quedan con snapshot `mock` y el botón también las borraría. Para la demo, arrancar con `ADAPTER_INGESTION=real`.

## 4. Ficha de @interbank

Con el backend en ingesta real (solo lectura): `GET /profiles/interbank` trae `recentPosts` con 12 publicaciones, ordenadas de la más nueva a la más antigua, `simulatedClaim: false` y ningún correo. En Playwright (sesión `demo@`) la sección "Publicaciones recientes" muestra 12 ítems con tipo, fecha relativa ("hace 22 minutos", "ayer"), texto recortado a 160 caracteres, hashtags, Me gusta, Comentarios y Interacción. La fórmula es (likes + comentarios) / seguidores: 11 500 likes + 123 comentarios sobre 227 985 seguidores da 5,1 %, que coincide con lo mostrado.

- **B4a (bajo): "me gusta" ocultos se muestran como 0.** Instagram devuelve -1 cuando el autor oculta los likes; `nonNegative` lo convierte en 0. En @interbank, 2 de 12 posts salen con "Me gusta: 0" y una interacción solo de comentarios (p. ej. 0 likes y 64 comentarios). Es una cifra engañosa en pantalla. Ajuste: guardar `null` o dejar de mostrar la fila cuando sea 0 y haya comentarios.
- **B4b (bajo): "Vistas" nunca aparece.** Los 12 posts guardados (6 de ellos videos) tienen `views = null`; el mapper lee `videoViewCount`, que el actor no entrega en este perfil. No rompe nada (la fila se oculta).

## 5. Rutas y comprobaciones

| Comprobación | Resultado |
| --- | --- |
| `prettier --check .` | 5 archivos con CRLF en el árbol de trabajo (el índice está en LF y `.gitattributes` fuerza LF). Con `--end-of-line auto`, limpio. CI en Linux no se ve afectado |
| `eslint .` | limpio |
| `typecheck` (backend, contracts, db, `astro check` 114 archivos, tests) | 0 errores |
| `npm run lint:deps` | sin violaciones (207 módulos, 876 dependencias) |
| `openapi.json` | regenerado idéntico (43 endpoints); contracts: 11/11 |
| Unit: `src/modules/profiles`, `src/modules/ingestion`, `tests/integration/profiles*`, `admin*` | 164 pasan, 2 saltados (reales sin env) |
| real-db: `admin-assets.real.integration`, contrato de snapshots y `data-slices.supabase` | pasan (con `SUPABASE_URL`) |
| Playwright Chromium, modo http (e2e-02, 03, 04, 12, 15, 17 y el nuevo 18) | 23 de 25 pasan; ver abajo |

Los dos fallos de Playwright no son de F9:

- **e2e-15 "la persona invitada que sigue el enlace"**: el test sigue el enlace de correo a `http://localhost:4321` (el `site_url` de Supabase), donde no hay nada. Es del entorno, no del producto.
- **e2e-17 FIN-M3**: está marcado `test.fail` y ahora pasa ("Expected to fail, but passed"). Es el defecto de la auditoría final (un cliente que tumba el media kit) y no tiene relación con F9; conviene revisarlo aparte.

### Otros hallazgos bajos

- **B3: `profileId` que no es UUID devuelve 500 `INTERNAL_ERROR`** en `refresh`, `remove` y `assign` (la columna es `uuid` y Postgres rechaza el valor; con el mock da 404). Solo lo ve un administrador y no filtra información. Validar `params.profileId` con `Id` en el borde.
- **B5: el botón "Actualizar" aparece también en perfiles ficticios.** Con ingesta real dispara una llamada a Apify (con costo) para un handle de fixture que no existe. Ocultarlo cuando `source === 'ficticio'`.
- **B6: el contador "ingestas del mes"** cuenta snapshots `apify` guardados desde el 1.º; la retención (3 por handle), el retiro y la purga lo hacen bajar. Es una cifra aproximada; el crédito en USD sí viene de Apify.
- **B7: `emailsOf` y `findByEmail` listan hasta 1000 usuarios** por llamada (ya documentado con `shortcut:` en el código); correcto para la demo.

## Tests añadidos

| Archivo | Qué cubre |
| --- | --- |
| `backend/tests/integration/admin-f9.http.test.ts` (4) | Contrato de los 6 endpoints (sin campos de más); asignar a Influencer da creador y borra lo declarado; `simulatedClaim` en ficha y tarjeta del feed y el correo del dueño ausente en ficha, feed y `me`; validación en el borde (correo inválido, 404, ficha retirada, cursor inválido) |
| `backend/tests/integration/admin-remove-fictitious.supabase.test.ts` (2, real-db) | Borrado en bloque aislado: cascada con cotización `RESTRICT`, solo ficticios, notificación colgando |
| `backend/tests/contract/ingestion/ingestion-repositories.contract.ts` (+1) | `countBySourceSince` (mock y Supabase pasan la misma suite) |
| `backend/tests/contract/ingestion/apify-not-found.test.ts` (2, 1 `it.fails`) | M1 con la respuesta cruda real del actor |
| `frontend/tests/e2e/e2e-18-f9-activos.spec.ts` (1) | Carga masiva (nuevo, ya existe, formato inválido), asignación desde el panel, etiqueta en la ficha, correo del dueño solo para el administrador y 403 en los 6 endpoints. Usa ingesta mock, así que no gasta Apify |

## Estado final

BD como estaba al empezar: 31 perfiles, 0 `e2e.`/`aud_f9`/`zz.`, 6 usuarios, 10 notificaciones, 6 cotizaciones, 2 campañas, 0 `simulated_claim`, snapshots 30 `mock` y 1 `apify`. El refresh de @interbank agregó un segundo snapshot; lo borré para dejar la BD igual. Usuario temporal `aud-admin@e2e.boostup.local` borrado. Procesos :3100 y :4421 detenidos; `frontend/dist-audit` borrado; archivos temporales de tokens borrados.

No ejecuté `db/tests` (RLS) ni las suites completas de 3 navegadores. El único uso de Apify fueron las 3 llamadas al actor descritas.
