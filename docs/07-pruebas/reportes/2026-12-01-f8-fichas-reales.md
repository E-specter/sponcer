# F8 reducida: fichas previas reales (2026-12-01)

Vía usada: `POST /api/v1/admin/profiles` (adminAddProfile) con un backend puntual en el puerto 3101,
`ADAPTER_INGESTION=real` y `ADMIN_EMAILS=demo@sponcer.local` por variables de entorno (`backend/.env` intacto).

## Llamadas a Apify: 6 de 6 (tope agotado)
| Handle | Resultado | Motivo |
|---|---|---|
| incakola | rechazado | El actor devolvió respuesta degradada de Instagram (privada, 0 seguidores, sin bio) |
| viabcp | rechazado | Cuenta pública, no profesional, 8 seguidores, 0 posts (no es la cuenta oficial) |
| sagafalabella | rechazado | `not_found` |
| gloriaperu | rechazado | Pública pero no profesional, 52 seguidores (no oficial) |
| **interbank** | **ingerido** | Pública, profesional, verificada, 227 975 seguidores, 12 posts |
| plazavea | rechazado | `not_found` |

Los rechazos son el filtro de ADR-001 funcionando; no se encontró bug en la ingesta. Los rechazados no se guardan.

## Ficha creada: `interbank` (role brand, unclaimed, sin dueño)
- Guardado: snapshot (bio, seguidores/seguidos, nº posts, verificada, URL externa, posts recientes) y foto copiada a Storage
  (`profile-images/interbank/…jpg`). No se versionan datos crudos.
- Clasificación: tier `mid`, engagement 0,75 %. Nichos: musica 0,75, viajes 0,55, finanzas 0,55 (todos `rules`).
  Esperado: finanzas. Desvío: el primer nicho es `musica` (probablemente hashtags de posts recientes); finanzas sí está asignado.
- GET `/api/v1/profiles/interbank` (cuenta Empresa demo): 200 con datos y clasificación.
- Feed de la Influencer demo (`/api/v1/feed?profileId=…`): aparece `interbank`.

## Pendiente
Solo hay 1 ficha real (objetivo 2–3). Sin crédito para más llamadas; reintentar con handles oficiales verificados a mano
(Apify devolvió datos degradados para incakola, vale revisarlo antes de descartarlo).

## Retiro
- Exclusión ARCO: `POST /api/v1/profiles/interbank/removal-requests` y luego `adminReviewRemoval` (aprobar) desde una cuenta admin.
- La ficha queda retirada y el handle en la lista de exclusión; no se reingiere.
