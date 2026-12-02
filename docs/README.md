---
responsable: leader
estado: vivo
ultima_actualizacion: 2026-11-25
---

# Documentación de Boostup

Fuente única de verdad del proyecto:

- un tema por archivo;
- se enlaza en lugar de repetir;
- cada archivo lleva frontmatter con `responsable`, `estado` y `ultima_actualizacion`.

Estados: `borrador` · `propuesto` · `aprobado` · `pendiente` · `vivo` (se actualiza siempre).

| Sección | Contenido |
|---|---|
| **00-proyecto** | [Visión y objetivos](00-proyecto/vision.md) · [Alcance y limitaciones](00-proyecto/alcance.md) · [Glosario](00-proyecto/glosario.md) |
| **01-requerimientos** | [RF-01](01-requerimientos/RF-01.md) · [02](01-requerimientos/RF-02.md) · [03](01-requerimientos/RF-03.md) · [04](01-requerimientos/RF-04.md) · [05](01-requerimientos/RF-05.md) · [06](01-requerimientos/RF-06.md) · [07](01-requerimientos/RF-07.md) · [08](01-requerimientos/RF-08.md) · [09](01-requerimientos/RF-09.md) · [10](01-requerimientos/RF-10.md) · [11](01-requerimientos/RF-11.md) · [12](01-requerimientos/RF-12.md) · [13](01-requerimientos/RF-13.md) · [14](01-requerimientos/RF-14.md) · [15](01-requerimientos/RF-15.md) · [16](01-requerimientos/RF-16.md) · [17](01-requerimientos/RF-17.md) · [No funcionales](01-requerimientos/no-funcionales.md) |
| **02-arquitectura** | [Ficha de arquitectura](02-arquitectura/ficha-arquitectura.md) · [Ficha técnica](02-arquitectura/ficha-tecnica.md) · [Backend hexagonal](02-arquitectura/backend-hexagonal.md) · [Frontend](02-arquitectura/frontend.md) · [Patrones por slice](02-arquitectura/patrones-por-slice.md) · [ADR](02-arquitectura/adr/README.md) |
| **03-diseno** | [Brief](03-diseno/brief.md) · [Tokens](03-diseno/tokens.md) · [Componentes](03-diseno/componentes.md) |
| **04-modulos** | [auth](04-modulos/auth.md) · [perfiles](04-modulos/perfiles.md) · [ingesta-instagram](04-modulos/ingesta-instagram.md) · [clasificacion](04-modulos/clasificacion.md) · [matching](04-modulos/matching.md) · [cotizaciones](04-modulos/cotizaciones.md) · [notificaciones](04-modulos/notificaciones.md) · [chat](04-modulos/chat.md) |
| **05-contratos** | [API](05-contratos/api.md) · [Esquema de BD](05-contratos/esquema-bd.md) · [Eventos y realtime](05-contratos/eventos-realtime.md) |
| **06-desarrollo** | [Convenciones](06-desarrollo/convenciones.md) · [Entorno local](06-desarrollo/entorno-local.md) · [Flujo de git](06-desarrollo/git-flujo.md) · [Protección de ramas](06-desarrollo/proteccion-ramas.md) · [Herramientas de IA](06-desarrollo/herramientas-ia.md) · [Plantilla de settings de Claude](06-desarrollo/claude-settings.example.json) |
| **07-pruebas** | [Estrategia](07-pruebas/estrategia.md) · [Casos E2E](07-pruebas/casos-e2e.md) · [Reportes](07-pruebas/reportes/README.md) |
| **08-despliegue** | [Ficha de despliegue](08-despliegue/ficha-despliegue.md) · [Variables](08-despliegue/variables.md) · [Rollback](08-despliegue/rollback.md) |
| **09-equipo** | [Responsables y propiedad de carpetas](09-equipo/responsables.md) · [RACI](09-equipo/raci.md) |
| **10-seguimiento** | [Roadmap](10-seguimiento/roadmap.md) · [Tablero](10-seguimiento/tablero.md) · [Decisiones pendientes](10-seguimiento/decisiones-pendientes.md) · [Changelog](10-seguimiento/changelog.md) |
