---
responsable: leader
estado: vivo
ultima_actualizacion: 2026-11-25
---

# Changelog

Formato [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Versiones con SemVer y tag `vX.Y.Z`.

## [Sin publicar]

## [1.7.0] - 2026-12-02

### Añadido

- Revisión manual en el panel: las cuentas públicas no profesionales de la carga masiva quedan pendientes con su snapshot y el admin las aprueba con un rol o las rechaza (ADR-011).
- Motivos exactos de rechazo en la carga masiva: privada, excluida por ARCO, no profesional, no existe, ya existe.
- Correo real con Gmail para registro y acceso, configurable por variables de entorno.
- Marca centralizada en `contracts/src/brand.ts`, con `npm run brand:apply` y `npm run demo:rename-domain` para cambiar de nombre sin recargar la base.

### Corregido

- El backend de la demo se colgaba tras ~23 cargas porque su salida iba a un pipe que nadie leía.
- Una exclusión ARCO bloquea la aprobación de una cuenta en revisión; una aprobación fallida se puede reintentar.
## [1.6.0] - 2026-12-01

### Añadido

- Panel de activos para administradores: carga masiva de @handles reales con resultado por handle, inventario con filtros, actualizar desde Instagram, retirar (como ARCO), retirar en bloque los ficticios y consumo de Apify (ADR-010).
- Asignación simulada de perfiles reales a cuentas demo, con la etiqueta "Simulación de demo · no verificado por el titular".
- La ficha muestra las publicaciones recientes ingeridas: texto, hashtags, interacción y fecha.

### Corregido

- Un handle inexistente se informa como "No existe"; avisos huérfanos purgados al retirar perfiles; el administrador sin registro puede ver fichas.
## [1.5.0] - 2026-12-01

### Añadido

- Influencers sugeridos por campaña según sus nichos y ciudades objetivo (RF-14).
- Métricas de campañas: presupuesto vs. comprometido, tasa de aceptación, cotizaciones por estado y alcance estimado.
- Media kit público y compartible del influencer, que solo el dueño publica u oculta (RF-17).
- Avisos cuando un perfil marca interés o visita tu ficha (RF-15).
- README del repositorio, RF-14 a RF-17, guion de la demo y datos de demo con historia.
- Primera ficha previa con datos reales de Instagram (F8).

### Corregido

- Pulido visual de la ruta de la demo en escritorio y móvil (menú, portada, barra inferior, fechas en es-PE).
- Avisos sin duplicados y borrados al retirar una ficha por ARCO; el media kit respeta el límite por visitante.
## [1.4.0] - 2026-11-27

### Añadido

- Cuentas Empresa (persona natural con DNI o jurídica con RUC con dígito verificador) e Influencer; la Empresa administra varias marcas, cada una con sus matches, cotizaciones y campañas (ADR-009).
- Registro completo en 4 pasos con consentimiento versionado (Ley 29733).
- Campañas (temporada, general, segmento, otro) con avance, y cotización a varios influencers a la vez.
- Cotizar sin match, con servicio del catálogo o como propuesta abierta.
- Visibilidad: interesados sin match y visitas al perfil, con contadores de 7 y 30 días.
- `DEMO_FRONTEND_PORT` para levantar la demo cuando el puerto 4321 está ocupado.

### Cambiado

- Los datos de demo se reparten en cuentas Empresa (`demo@`) e Influencer (`demo-influencer@`).
- Las cotizaciones anteriores pasan a una campaña "General" por marca.

### Seguridad

- RLS en las tablas nuevas; límite de registros por usuario y de cotizaciones por marca y hora.
## [1.3.0] - 2026-11-27

### Añadido

- Administradores nombrados desde la app (además de `ADMIN_EMAILS`), invitaciones por correo y alta de perfiles por @handle (ADR-008).
- Panel de administración con cuatro secciones: exclusiones, perfiles, invitaciones y administradores.
- Correo real opcional con Brevo y plantillas de correo en español.

### Seguridad

- El registro exige confirmar el correo y los permisos de administrador solo se dan con el correo confirmado.
- Protección de ramas en `main` y `develop`: todo entra por PR con CI en verde.

### Corregido

- `/admin/*` responde 404 real a quien no es administrador.
## [1.2.1] - 2026-11-25

### Corregido

- Demo pública: los formularios (acceso demo, enlace mágico, cierre de sesión) daban 403 a través del túnel; ahora se acepta el origen público con una protección CSRF propia, cookies `Secure` y enlaces con la URL pública.
- El script del túnel verifica el acceso demo de punta a punta antes de compartir la URL.

### Añadido

- Pruebas de efectividad de la búsqueda (Mariana).

## [1.2.0] - 2026-11-25

### Añadido

- Búsqueda en Descubrir por nombre, handle, bio y nichos (sin distinguir mayúsculas ni tildes) y filtro por ciudad; la ciudad pasa a ser un catálogo.
- Paginación con "Cargar más" en matches y cotizaciones.
- Panel de exclusiones para administradores (`ADMIN_EMAILS`): aplicar o rechazar pedidos de titulares (Ley 29733), reemplaza el SQL manual.
- Demo pública con túneles de Cloudflare y acceso con cuentas demo (ADR-007, `npm run demo:tunnel`).
- E2E en Chromium, Firefox y WebKit.

### Corregido

- El feed real ya no oculta perfiles sin embedding.
- Retirar una ficha no puede revertirse por una edición concurrente.
- Cursores de paginación estrictos (400 si están corruptos) en todos los listados.
- Límites por IP con la IP real del cliente a través del BFF.
- El chat recupera mensajes enviados antes de terminar la suscripción a Realtime.
- Se conservan solo los últimos 3 snapshots por cuenta.

## [1.1.0] - 2026-11-25

### Añadido

- Tarjetas del feed con foto y bio, con la procedencia del dato ("Bio compartida · Instagram" / "Declarado en Sponcer"); foto también en el panel lateral y en la ficha.
- Fotos ficticias generadas para los 30 perfiles de demostración.
- Ingesta real: copia de la foto de perfil en Supabase Storage (`profile-images`), borrada al retirar la ficha.
- Verificación visual con Playwright obligatoria al cierre de cada implementación con UI (`npm run e2e:visual -w frontend`), con detección de desborde horizontal e imágenes rotas.

### Corregido

- Hidratación del perfil activo, desborde horizontal en móvil y ajustes de diseño según Figma.

## [1.0.0] - 2026-11-25

### Añadido

- F1: contratos (zod, 18 endpoints, OpenAPI, 30 perfiles semilla), monorepo y CI; core API hexagonal con 8 slices en mock; BD Supabase (migraciones, RLS, Realtime, seed); frontend Astro v7 completo en mock.
- F2: adaptadores reales Supabase en todos los slices; ingesta Apify (ACL); clasificación con e5 local; matching con pgvector (RPC `match_candidates`); RPC transaccionales (servicios, reclamo, cotizaciones); login por enlace mágico, BFF y Realtime de solo lectura.
- F4: suite E2E Playwright (9 flujos) y accesibilidad axe sin violaciones; ingesta bajo demanda de handles desconocidos con límite por usuario; fichas `noindex`; despliegue local verificado en clon limpio; caché del modelo e5 persistente con precarga.
- Diseño: dirección visual de Figma aplicada (tokens, componentes, portada, app escritorio/móvil).
- F3: integración punta a punta en modo real; retiro de ficha borra snapshots, clasificación y embedding y bloquea el handle (Ley 29733).

- F0: documentación base (`docs/`), ADR-001 a 006, definiciones de agentes, reglas de bloqueo de git, plantilla de PR, CODEOWNERS y roadmap.
