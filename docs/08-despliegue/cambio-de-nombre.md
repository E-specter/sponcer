---
responsable: backend
estado: borrador
ultima_actualizacion: 2026-12-02
---

# Cambio de nombre del producto (ADR-011)

Cambia la marca sin recargar la base: los perfiles, empresas y asignaciones se conservan. **Nunca uses `db:reset`**: borra los perfiles reales.

1. Edita `contracts/src/brand.ts` (`name`, `claimPrefix`, `demoDomain`).
2. `npm run brand:apply` regenera `config.jsonc` y las plantillas de correo. Si cambió el prefijo, corre también `npm run contracts:build` (el prefijo está en `openapi.json`).
3. `npm run demo:rename-domain -- --from boostup.local --to <nuevo>.local` cambia el email de las cuentas demo con la admin API de Supabase. Es idempotente: si ya no hay cuentas del dominio anterior, no hace nada, y omite las que chocarían con un correo existente.
4. `npm run demo:accounts` fija `DEMO_PASSWORD` y comprueba que estén las cuentas necesarias.
5. Si cambia algún correo de administrador, actualiza `ADMIN_EMAILS` en `backend/.env`.
6. Relanza la demo (backend y frontend). Los códigos de reclamo emitidos con el prefijo anterior dejan de verificar (caducan en 30 min).

`contracts/fixtures/users.json` y `db/supabase/seed.sql` conservan el dominio anterior hasta que se editen a mano; solo importan al recargar una base vacía.
