---
responsable: Eduard
estado: aprobado
ultima_actualizacion: 2026-12-02
---

# ADR-011: Revisión manual, correo real con Gmail y marca centralizada (F10)

## Contexto

Al cargar perfiles reales el 2-dic: varias cuentas públicas marcadas por Instagram como no profesionales se descartaban aunque fueran de influencers reales; el registro y el login solo funcionaban con Mailpit local; y el equipo decidió cambiar el nombre de la plataforma (aún sin definir).

## Decisiones (aprobadas por Eduard el 2-dic)

1. **Revisión manual:** en la carga del panel de activos, una cuenta pública pero no profesional se guarda con su snapshot en `ingestion_reviews` y queda pendiente. El admin ve sus datos y decide: aprobar con un rol (crea la ficha previa desde el snapshot guardado, sin otra llamada a Apify) o rechazar. Las privadas, inexistentes y excluidas por ARCO se siguen descartando. La ingesta bajo demanda de la búsqueda pública sigue exigiendo cuenta profesional (ADR-001).
2. **Correo real con Gmail:** Supabase Auth envía los enlaces de registro y acceso por `smtp.gmail.com:587` con una contraseña de aplicación de una cuenta del equipo. Credenciales solo en variables de entorno. Sin ellas, Mailpit como hasta ahora.
3. **Ruta de cambio de nombre** en tres capas:
   - **Marca visible** (logo, títulos, textos, correos, README, docs): sale de `contracts/src/brand.ts`; las plantillas de correo se generan con `npm run brand:apply`.
   - **Identificadores visibles:** prefijo del código de la bio y dominio de las cuentas demo salen de la misma constante; las cuentas demo se migran sin recargar la base.
   - **Internos** (paquetes `@sponcer/*`, `project_id` de Supabase, repositorio): no se tocan antes de la presentación; cambiar el `project_id` crea una base nueva y perdería los datos reales cargados.

## Consecuencias

- La carga de un @handle devuelve `created` o `in_review`.
- Gmail limita a ~500 correos diarios y puede marcar como spam: suficiente para la demo.
- El cambio de nombre visible toma minutos una vez definido.
