---
responsable: audit
estado: observaciones
ultima_actualizacion: 2026-12-01
---

# Auditoría final: complementos de la presentación (métricas, sugeridos, media kit, avisos de visibilidad)

Rama `feat/pulido-final` (`git diff origin/develop...HEAD`). Sin commits ni `npm install`. Stack: Supabase local (5552x) con el seed de demo nuevo (fechas relativas), backend real en :3100 (`ADAPTER_INGESTION=mock`, resto `real`) y frontend compilado en `frontend/dist-audit` (borrado al terminar) en :4421 con `PUBLIC_API_MODE=http`, `PUBLIC_AUTH_MODE=supabase`. No toqué `frontend/dist` ni :4321/:4322. La ingesta de fichas reales de F8 (`interbank`, sin dueño) quedó intacta.

## Resultado: **OBSERVACIONES** (sin bloqueantes para la demo; 3 medios, 5 bajos)

Contrato, arquitectura y seguridad de datos están bien: el media kit no filtra correo, documento ni ids de usuario; los endpoints de la marca responden 403 a quien no es dueño; las cifras de métricas coinciden con el seed; la ruta de la demo corre completa en modo http contra el backend real. Los defectos son de robustez y de privacidad residual, ninguno rompe el guion si se respeta "no correr pruebas durante la demo".

## Hallazgos

### Medios

**FIN-M1. Un interés repetido en ráfaga crea avisos `interest_received` duplicados.**
`notifications/application/event-handlers.ts` (`notifyProfile`): el `exists()` y el `add()` no son atómicos y no hay índice único. 8 `POST /interactions` simultáneos (doble clic, reintento del navegador) del mismo actor al mismo destino dejaron **3 avisos** idénticos en la campana del destinatario. Secuencial sí deduplica. Arreglo: índice único parcial sobre `(user_id, kind, payload->>'profileId', payload->>'targetProfileId')` para `interest_received` y `on conflict do nothing`, o deduplicar en `interact`.
Test: `final-audit.e2e.supabase.test.ts` › `it.fails('FIN-M1 …')`.

**FIN-M2. Los avisos copian el `@handle` y el nombre del actor y la exclusión (ARCO) no los borra.**
Los avisos `profile_viewed`/`interest_received` guardan `handle` y `fullName` en `notifications.payload` (los anteriores solo guardaban ids). Cuando el actor ejerce su exclusión (`removal-requests` por el dueño, `ProfileRemoved`), el aviso ya entregado al otro usuario sigue mostrando `@handle` y nombre. RNF-05 y la Ley 29733 exigen el borrado de lo que se muestra del titular; la lista de Visibilidad sí lo excluye, la campana no. Arreglo: guardar solo `profileId` y resolver el handle al leer (excluyendo retirados), o purgar/anonimizar `notifications` en el handler de `ProfileRemoved`.
Test: `it.fails('FIN-M2 …')`.

**FIN-M3. La página pública `/mediakit/<handle>` no reenvía la IP del visitante: el límite de 60/min es global y al pasarse la página responde 500 a todos.**
`frontend/src/pages/mediakit/[handle].astro` llama `call('getMediaKit', { params })` sin `clientIp` (solo `/bff/*` lo reenvía). El backend ve siempre la IP del servidor SSR y todos los visitantes comparten un solo contador (`app.ts` `MEDIA_KIT_LIMIT_PER_MINUTE = 60`). Reproducido: 66 peticiones seguidas con distintos `X-Forwarded-For` → de la 57 en adelante `500` para cualquier visitante hasta pasado el minuto (el `RATE_LIMITED` no se captura y sale como error 500, no 429). Un solo cliente (o un rastreador) puede dejar sin media kit a quien lo abra en ese minuto, justo durante la demo si alguien refresca mucho. El límite en el backend sí funciona por IP cuando la petición trae `X-Forwarded-For` (probado: 61.ª → 429, otra IP no se ve afectada).
Arreglo: pasar `clientIp` (`CF-Connecting-IP` / `Astro.clientAddress`, como hace `bff/[name].ts`) y mostrar un 429 amable ante `RATE_LIMITED`.
Test: `e2e-17-final-demo.spec.ts` › `test.fail('FIN-M3 …')` (solo Chromium; tarda 1 min).

### Bajos / informativos

- **FIN-B1. Paridad mock/real de `Profile.mediaKitPublic`.** El adaptador real siempre devuelve `mediaKitPublic` (columna con default `false`); el mock lo omite. El test `real-adapters.review` (`toEqual(profile)`) fallaba por ello (1 fallo en `real-db`). Lo dejé verde guardando el perfil con `mediaKitPublic: false`; conviene normalizar en el dominio (`?? false` en ambos).
- **FIN-B2. El modo simulado (plan B de la demo) difiere del real.** `frontend/src/lib/api/mock/index.ts`: los sugeridos excluyen cualquier cotización (no solo las abiertas) y filtran por `nicho OR ciudad` en vez de reordenar todo; `campaignSuggestions` de campaña ajena da 404 (real: 403); `setMediaKitVisibility` de una marca da 403 (real: 400); el mock de `getMediaKit` no comprueba perfil retirado. Con el mock, Verano 2027 no sugiere a Camila ni a Fiorella; con el backend real sí sugiere a Camila (cotización completada, no abierta) pese al texto "aún no cotizaste".
- **FIN-B3. "Interacción 0.0 %" en el media kit de @sofi** (y en casi todas las tarjetas del seed): `engagementRate` es 0 en los fixtures. En una página pública para compartir se ve como dato roto. Además `formatPercent` usa punto decimal mientras las cifras usan coma ("6,5 mil").
- **FIN-B4. Los sugeridos salen del top 100 del feed** (`POOL = 100` en `campaign-suggestions.ts`) y se reordenan por nichos/ciudades objetivo: con más de 100 candidatos, un influencer que encaja pero quedó fuera del top 100 no se sugiere. Con las fichas reales de F8 no afecta; documentarlo. La existencia de una campaña ajena se distingue por 403 vs 404 (UUID, sin impacto práctico).
- **FIN-B5. Documentación y política.** `privacidad.astro` no menciona la publicación del media kit ni los avisos con el @handle del visitante (RF-15 pide informar del registro de visitas: sí está; RF-17 no tiene equivalente); `no-funcionales.md` (RNF-05) sigue diciendo que las fichas son solo para autenticados y `noindex`, sin exceptuar el media kit publicado por el dueño (la página es indexable, `Base.astro` no pone `noindex`); `docs/04-modulos/*.md` no describen sugeridos, métricas ni media kit.

### Defectos de la suite corregidos por audit

- **Ensuciaba la demo:** `real-adapters.review.supabase.test.ts` (F2-A-1) creaba una campaña "F2-A-1" en la marca **sembrada Andina** y no la borraba; cada corrida de `real-db` añadía una campaña "activa" a las métricas de la demo (vi "Campañas: 3" con dos "F2-A-1" tras mi primera corrida). Ahora la borra en `finally`. Borré a mano las 2 que habían quedado (`campaigns` vuelve a 2).
- **Avisos con @handle rompían 5 pruebas de Playwright** (axe-f7 `/visibilidad` en 3 navegadores y e2e-16 visibilidad en 2): el listado "Novedades" ahora también contiene `@handle` y `listitem` ya no era único. Acoté los localizadores a `.vis-list`. No es un defecto del producto.
- `db` (RLS) falló una vez (`serviceCount` cambió durante el test) por escrituras concurrentes del agente de F8; repetido 3 veces: 222/222.

## Verificado sin hallazgos

1. **Seguridad**
   - `getMediaKit`: respuesta con exactamente `card, ingested{followers,postsCount,isVerified,externalUrl,fetchedAt}, services, updatedAt`; sin correo, documento, `ownerUserId` ni `declared`; 404 idéntico para no publicado, marca, inexistente y retirado; 400 para handle inválido; mayúsculas/@ resueltas; 404 inmediato tras la exclusión ARCO del dueño y tras `status = removed` por SQL; el dueño no puede reactivarlo (404).
   - `setMediaKitVisibility`: 401 anónimo; 403 tercero (marca o influencer); 400 perfil de marca o cuerpo inválido; solo el dueño creator publica y oculta. HTML de `/mediakit/sofi.moda.demo` sin correos ni `DEMO_PASSWORD`. **No verifiqué** el bundle del frontend en busca de secretos (grep de la service key y del token de Apify): solo comprobé el HTML de la página pública y que `DEMO_PASSWORD` no aparece en él.
   - `campaignMetrics` y `campaignSuggestions`: 403 al influencer, a otra empresa, a un perfil creator propio y a una marca propia que no es dueña de la campaña; 401 sin sesión; 400 con `profileId`/`limit` inválidos (0 y 21); 404 campaña inexistente. Las respuestas no traen correos ni documentos.
   - Avisos: `interest_received`/`profile_viewed` llegan solo al dueño del destino, con `profileId`, `targetProfileId`, `handle`, `fullName` (sin correo ni `userId`); el actor y un tercero no los ven; descartar no avisa; el interés recíproco crea `match_created` y no un segundo `interest_received`; perfil sin dueño no genera aviso; visita propia, del mismo tipo o repetida el mismo día no suma; un tercero no puede registrar visitas en nombre de otro (403). Repetición secuencial no duplica (ver FIN-M1 para la ráfaga).
   - Rate limit del endpoint público: 60/min por IP con `X-Forwarded-For`, 429 `RATE_LIMITED`, otra IP no se ve afectada (ver FIN-M3 para el SSR).
2. **Corrección contra el seed** (calculado de `ig_snapshots` y `quotes` de la BD): Verano 2027 → `budgetPen 15000`, `quotes 5`, `committedPen 1949` (699 completada + 1250 aceptada), `acceptanceRate 2/3`, `creatorsQuoted 5`, `estimatedReach 68191` (36104 + 32087), `byStatus {completed, accepted, rejected, negotiating, sent: 1}`; General de Rumbo → tasa `null`, monto 0, alcance 0, 1 creador; totales (`campaigns`, `budgetPen`) coherentes. Sugeridos: excluyen a Lucía, Alessandra y Valeria (abiertas), sin repetidos, los que aciertan nicho/ciudad (gastronomía, fitness; Lima, Arequipa) van antes, límite respetado.
3. **Ruta de la demo (http, backend real, `docs/08-despliegue/guion-demo.md`)**: media kit de @sofi visible sin sesión (200, servicios y tarifas, "Contactar en Boostup") y 404 para @valeria sin publicar; `demo@`: Descubrir con tarjetas, Verano 2027 con **Sugeridos** y cotizaciones, **Métricas** (totales y fila por campaña, 67 %, S/ 1.949 de S/ 15.000, 68,2 mil seguidores); `demo-influencer@`: Visibilidad con 2 intereses y 5 visitas en 7 días (4 y 6 en 30 días), listas con 4 interesados y visitas, campana con 3 sin leer, cotización de @rumbo.viajes.demo, media kit publicado en el panel con el interruptor activo. Una marca real visita e interesa a un creador y la campana de este muestra "@handle visitó tu perfil" y "@handle se interesó en tu perfil" una sola vez, sin correo ni id de usuario. Nada vacío ni con alertas de error. Solo lectura sobre el seed (no acepté ni cotizé): la BD queda con los mismos conteos.
4. **Matriz**: contratos 11/11 y `openapi.json` regenerado idéntico (37 endpoints); `lint:deps` verde (202 módulos); typecheck 0 errores (backend, contracts, db, frontend `astro check` 110 archivos, tests de frontend); `eslint` y `prettier --check --end-of-line auto` limpios (código, tests y docs; `frontend/dist-audit` excluido).

## Resultados de la matriz

| Suite | Resultado |
|---|---|
| backend `unit` | 67 archivos / 792 pasan (2 saltados) |
| backend `real-db` | 307 pasan, 2 fallos esperados (`it.fails` FIN-M1, FIN-M2), 15 saltados (Apify) |
| `db` (RLS) | 222/222 |
| `contracts` | 11/11 |
| Playwright (Chromium, Firefox, WebKit) | corrida completa: 302 pasan, 8 saltados (axe en Firefox, conocido), 5 fallos por locator ambiguo (arreglados en la suite); tras el arreglo, e2e-16, e2e-17, axe-f7 y axe-final en los 3 navegadores: 78 pasan, 6 saltados (axe en Firefox). FIN-M3 pasa como `test.fail` |

## Tests añadidos o actualizados

| Archivo | Qué cubre |
|---|---|
| `backend/tests/contract/real/final-audit.e2e.supabase.test.ts` (nuevo, 21 casos, 2 `it.fails`) | HTTP real con JWT y Supabase: métricas exactas contra el seed, sugeridos, media kit (privacidad, 404, ARCO, solo dueño, rate limit), avisos (handle, sin duplicados secuenciales, match, ráfaga, sin dueño) y ruta de demo de solo lectura |
| `frontend/tests/e2e/e2e-17-final-demo.spec.ts` (nuevo, 5 pruebas, 1 `test.fail`) | Guion de la demo en modo http: media kit sin sesión, `demo@`, `demo-influencer@`, avisos reales en la campana, FIN-M3 |
| `frontend/tests/e2e/a11y/axe-final.spec.ts` (nuevo, 6 pruebas) | axe WCAG 2.1 AA a 1440 y 414 px: media kit (y su 404), panel con el interruptor, métricas y detalle con sugeridos (el de campañas se salta en Firefox, F5-O-6) |
| `backend/tests/contract/real/real-adapters.review.supabase.test.ts` | `mediaKitPublic: false` explícito (FIN-B1) y borrado de la campaña F2-A-1 de la marca sembrada |
| `frontend/tests/e2e/a11y/axe-f7.spec.ts`, `e2e-16-f7-empresas-campanas.spec.ts` | Localizadores acotados a `.vis-list` |

Los `it.fails`/`test.fail` pasan hoy porque el defecto existe; al corregirlos fallarán y hay que quitar `.fails`/`test.fail`.

## Estado al terminar

- BD con los mismos conteos que al empezar (perfiles 31, campañas 2, cotizaciones 6, notificaciones 10, visitas 21, intereses 12, etc.), 0 perfiles `zz.`/`e2e.`, 0 usuarios de prueba; 6 cuentas demo intactas con su contraseña (`DEMO_PASSWORD` de `backend/.env`). Las fichas de F8 (`interbank`) no se tocaron.
- Procesos :3100 y :4421 detenidos; `frontend/dist-audit` borrado; sin servidores abiertos.
- Recomendación para la demo: no correr `real-db` ni Playwright contra la BD de la demo después del último `db:reset` (la suite antigua ensuciaba campañas, ya corregido; los E2E limpian lo suyo); si ocurre, `npm run db:reset`.
