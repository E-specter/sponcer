# Sponcer

**Sponcer** conecta a empresas con influencers de Instagram. Cada perfil se arma a partir de sus datos públicos de Instagram y de lo que declara en la plataforma, se clasifica por nicho y se recomienda a la contraparte compatible. Desde ahí se puede marcar interés, hacer match, conversar, cotizar por campañas y ver quién se interesa en ti.

> Proyecto académico desarrollado en una semana intensiva (25-nov al 2-dic de 2026). Versión actual: [v1.4.0](https://github.com/E-specter/sponcer/releases/latest).

## Qué hace

| Para la Empresa                                                                                                | Para el Influencer                                                              |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Registro como persona natural (DNI) o jurídica (RUC con dígito verificador)                                    | Registro y reclamo de su cuenta de Instagram con un código en la bio            |
| Varias **marcas** por empresa, cada una con sus matches, cotizaciones y campañas                               | Una o más cuentas de Instagram, cada una con su catálogo de servicios y tarifas |
| **Descubrir** influencers ordenados por compatibilidad, con búsqueda, nichos y ciudad                          | Descubrir marcas compatibles con su perfil                                      |
| **Campañas** (temporada, general, segmento u otra) y cotización a varios influencers a la vez, con o sin match | Recibir cotizaciones, negociar y aceptar o rechazar                             |
| **Visibilidad:** quién marcó interés o visitó cada marca                                                       | **Visibilidad:** qué marcas se interesaron o vieron su perfil                   |
| Chat con cada match y notificaciones en tiempo real                                                            | Chat con cada match y notificaciones en tiempo real                             |

Además:

- **Fichas previas:** cualquier cuenta pública profesional aparece con sus datos públicos antes de registrarse.
- **Derechos ARCO:** cualquier titular puede pedir su exclusión (Ley 29733), y un panel de administración la revisa.

## Arquitectura

```mermaid
flowchart LR
  subgraph Navegador
    UI[Astro + islas React]
  end
  subgraph Servidor
    BFF[BFF Astro SSR<br/>cookies httpOnly, CSRF]
    API[API Express + TypeScript<br/>hexagonal por capacidad]
  end
  subgraph Supabase
    PG[(Postgres + pgvector<br/>RLS en todas las tablas)]
    AUTH[Auth: enlace mágico]
    RT[Realtime]
    ST[Storage]
  end
  APIFY[Apify<br/>datos públicos de Instagram]
  E5[Embeddings e5<br/>locales, sin servicios pagos]

  UI --> BFF --> API --> PG
  BFF --> AUTH
  UI -. solo lectura .-> RT
  API --> ST
  API --> APIFY
  API --> E5
```

- **Monorepo** con npm workspaces: `contracts` (esquemas Zod y OpenAPI, la fuente única de verdad), `backend`, `frontend` y `db`.
- **Backend hexagonal** por capacidad: auth, perfiles, ingesta, clasificación, matching, cotizaciones y campañas, notificaciones y chat. Cada adaptador tiene una versión simulada (`ADAPTER_<SLICE>=mock`) para desarrollar sin servicios externos.
- **Matching:** clasificación por reglas más embeddings multilingües (e5) y similitud con pgvector. El puntaje es explicable: el feed muestra por qué se recomienda cada perfil.
- Decisiones de arquitectura en [`docs/02-arquitectura/adr`](docs/02-arquitectura/adr/README.md) (ADR-001 a ADR-009).

## Cómo correrlo

Requisitos: Node ≥ 22.23, Docker Desktop y la [CLI de Supabase](https://supabase.com/docs/guides/local-development/cli/getting-started).

```bash
npm ci
npm run db:start                     # Supabase local (puertos 5552x)
npm run db:reset                     # migraciones + datos de demo
cp backend/.env.example backend/.env # y completa las claves que imprime db:start
npm run dev                          # API en :3000, web en :4321
```

Para trabajar sin Supabase, deja `ADAPTER_*=mock` en `backend/.env` y `PUBLIC_API_MODE=mock` con `PUBLIC_AUTH_MODE=mock` en `frontend/.env`.

**Demo pública** desde una PC local con túneles de Cloudflare ([guía](docs/08-despliegue/demo-publica.md)):

```bash
npm run demo:accounts   # contraseña de las cuentas demo
npm run demo:tunnel     # imprime la URL pública; DEMO_FRONTEND_PORT=4322 si el 4321 está ocupado
```

Cuentas demo (botón "Entrar con una cuenta demo"): `demo@sponcer.local` (Empresa con dos marcas) y `demo-influencer@sponcer.local` (Influencer), más `usuario1@` a `usuario4@`.

## Calidad

- **Pruebas:** unitarias, de contrato de puertos, integración HTTP, contra la base real (RLS de cada tabla y RPC) y E2E con Playwright en Chromium, Firefox y WebKit, con auditoría de accesibilidad (axe) y una suite visual a 1440 y 414 px.
- **Auditoría independiente** en cada fase antes de publicar ([reportes](docs/07-pruebas/reportes)).
- **CI en GitHub Actions:** lint, tipos, tests y reglas de dependencia. `main` y `develop` están protegidas y todo entra por PR con CI en verde.
- **Privacidad:** RLS en todas las tablas, secretos solo en variables de entorno, consentimiento versionado y derecho de exclusión (Ley 29733).

## Documentación

Toda la documentación vive en [`docs/`](docs/README.md): visión y alcance, requerimientos (RF-01 a RF-17), arquitectura y ADR, diseño, módulos, contratos, pruebas, despliegue, equipo y seguimiento ([changelog](docs/10-seguimiento/changelog.md)).

## Equipo

| Integrante                                                               | Área                                                                  |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| Eduard ([@E-specter](https://github.com/E-specter))                      | Liderazgo técnico, ingesta de Instagram, núcleo de la API, despliegue |
| Leyla ([@lnaragio14](https://github.com/lnaragio14))                     | Clasificación por nicho, matching y visibilidad                       |
| Esteban ([@esteban-abanto-2709](https://github.com/esteban-abanto-2709)) | Frontend, diseño, chat y notificaciones                               |
| Mariana ([@MPachas17-hub](https://github.com/MPachas17-hub))             | Calidad y pruebas, base de datos, cotizaciones y campañas             |
