---
responsable: Eduard
estado: verificado (ejecución completa, 2026-11-25)
ultima_actualizacion: 2026-11-25
---

# Demo pública (túneles de Cloudflare)

Decisión y riesgos: [ADR-007](../02-arquitectura/adr/ADR-007-demo-publica.md). Requiere la PC local ya desplegada ([ficha](ficha-despliegue.md)) y Supabase arrancado (`npm run db:start`).

## Pasos

1. En `backend/.env` añade `DEMO_PASSWORD=<contraseña>` (mínimo 6 caracteres; no se versiona). Sin ella `demo:accounts` sale con error.
2. `npm run demo:accounts -w backend`: fija esa contraseña a los usuarios `*@sponcer.local` existentes (no crea usuarios; idempotente) y lista los actualizados.
3. `npm run demo:tunnel -w backend`: abre dos quick tunnels (`cloudflared@0.7.3` vía `npx`, sin cuenta), recompila el frontend con `PUBLIC_SUPABASE_URL` del túnel y `PUBLIC_DEMO_LOGIN=true` (solo variables de proceso; `frontend/.env` no se toca), arranca backend (si no corre) y frontend, comprueba `/`, `/login` y `/auth/v1/health` a través de los túneles e imprime la URL a compartir.
4. Comparte la URL del frontend. Los visitantes entran con "Entrar con una cuenta demo".

La URL cambia en cada arranque, y la PC debe seguir encendida. `additional_redirect_urls` en `db/supabase/config.jsonc` ya admite `https://*.trycloudflare.com/auth/callback` (tras cambiarlo hay que reiniciar Supabase con `npm run db:stop` y `npm run db:start`; no borra datos).

## Qué se expone y qué no

- Expuesto: frontend (:4321) y API de Supabase (:55521: auth, REST y Realtime con anon key + RLS).
- No expuesto: backend (:3000, solo lo llama el BFF), Postgres (:55522), Studio y Mailpit.

## Riesgos

- Cualquiera con la URL entra como usuario demo mientras dure la demo (datos ficticios).
- La API de Supabase queda en Internet; la protege RLS.
- La contraseña demo queda fijada en la BD local: cámbiala o ejecuta `db:reset` al terminar.

## Apagar

Si el puerto 4321 ya lo usa otro proyecto, elige otro: `DEMO_FRONTEND_PORT=4322 npm run demo:tunnel`.

`Ctrl+C` en la terminal de `demo:tunnel` (cierra túneles y servidores que lanzó). Si quedó algo vivo, en Windows: `taskkill /PID <pid> /T /F`. Para volver al modo local, recompila con `npm run build` (usa `frontend/.env`).

## Correo real con Gmail

[ADR-011](../02-arquitectura/adr/ADR-011-revision-correo-marca.md) (reemplaza a Brevo, [ADR-008](../02-arquitectura/adr/ADR-008-usuarios-reales.md)). Por defecto Supabase Auth envía a Mailpit local. Para enviar a correos reales por Gmail (`smtp.gmail.com:587`, ~500 correos/día):

1. En la cuenta Google del equipo activa la verificación en dos pasos (Cuenta de Google → Seguridad). Sin ella no se pueden crear contraseñas de aplicación.
2. Crea la contraseña de aplicación en <https://myaccount.google.com/apppasswords>: ponle un nombre (p. ej. "Supabase demo") y copia las 16 letras (sin espacios).
3. Copia `db/.env.example` a `db/.env` (no se versiona) y rellena `SMTP_HOST=smtp.gmail.com`, `SMTP_USER=<cuenta@gmail.com>`, `SMTP_PASS=<16 letras>` y `SMTP_SENDER=<cuenta@gmail.com>` (Gmail reescribe el remitente a la cuenta autenticada). El nombre visible del remitente sale de la marca (`sender_name`, `npm run brand:apply`).
4. Reinicia Supabase **sin perder datos**. `supabase stop` conserva los volúmenes (solo `--no-backup` los borra: "Deletes all data volumes after stopping", `supabase stop --help`); la base real cargada sigue ahí al volver a arrancar. El CLI no reinicia un servicio suelto y el contenedor de auth solo lee sus variables al crearse, así que se detiene y arranca el stack entero (PowerShell, cargando `db/.env`):

```powershell
npm run db:stop   # NUNCA con --no-backup ni db:reset: borran los datos
Get-Content db/.env | Where-Object { $_ -match '^\s*[A-Z_]+=' } | ForEach-Object { $k,$v = $_ -split '=',2; Set-Item "env:$k" $v }
$env:SUPABASE_AUTH_EMAIL_SMTP_ENABLED='true'; npm run db:start
```

Reiniciar el stack corta la demo en vivo 1 a 2 minutos: hazlo antes de presentar. Después relanza `demo:tunnel` (la URL cambia).

Sin esas variables (o sin el interruptor) todo sigue igual: Mailpit, y `supabase start` funciona en un clon limpio. Por qué así: en `db/supabase/config.jsonc` el bloque `auth.email.smtp` queda con `enabled: false` y `host/user/pass/admin_email` leídos de `env(SMTP_*)`; el CLI no deja vacío un `env(VAR)` sin definir (lo pasaría literal a Auth, por eso hay que definir `SMTP_HOST` al encender), pero sí permite sobrescribir una clave existente con `SUPABASE_<RUTA_EN_MAYÚSCULAS>` (aquí `SUPABASE_AUTH_EMAIL_SMTP_ENABLED`; verificado en CLI 2.x leyendo las variables `GOTRUE_SMTP_*` del contenedor de Auth). `auth.rate_limit.email_sent` está en 30/h (solo aplica con SMTP real; con Mailpit el CLI no limita). Los correos pueden caer en spam la primera vez: pide marcar "no es spam".

## Plantillas y nombre de marca

`contracts/src/brand.ts` es la fuente del nombre. `npm run brand:apply` regenera `db/supabase/templates/*.html` (nombre en cuerpo) y el asunto de cada plantilla y `sender_name` en `config.jsonc`; es idempotente. Después reinicia el stack como arriba para que Auth cargue las plantillas.

Seguridad del registro: `auth.email.enable_confirmations = true` (un `signUp` público no obtiene sesión hasta confirmar el correo; los usuarios de demo/seed ya nacen confirmados) y el backend solo da `isAdmin` a correos verificados. Las plantillas de correo (`db/supabase/templates/{invite,magic_link,confirmation}.html`, en español) enlazan a `/auth/callback?token_hash=...&type=...`, que el frontend canjea con `verifyOtp`. Tras cambiar `config.jsonc` o las plantillas hay que reiniciar el stack (`supabase stop && supabase start`). Invitaciones: máx. 20/hora por administrador (`RATE_LIMITED`).

Los correos pueden llegar a spam (sin dominio propio). Las invitaciones usan `APP_URL` (`demo:tunnel` se la pasa al backend si lo arranca él; si el backend ya corría, reinícialo con `APP_URL=<url del frontend>`).
