---
responsable: Eduard
estado: vivo
ultima_actualizacion: 2026-12-01
---

# Guion de la demo final (5–7 minutos)

Recorrido para la presentación del 2-dic. Cada paso dice qué cuenta usar, qué mostrar y qué decir en una frase. Las cuentas demo entran con el botón **"Entrar con una cuenta demo"** de `/login`, sin esperar correos.

## Antes de presentar (30 minutos antes)

1. Cerrar lo que no se use (otros proyectos, pestañas pesadas): la PC necesita memoria libre.
2. Abrir Docker Desktop y esperar a que diga "Engine running".
3. En la raíz del repo:
   ```bash
   npm run db:start
   npm run demo:accounts   # contraseña de las cuentas demo
   ```
   **No correr `npm run db:reset` el día de la demo:** borra la ficha real de @interbank (F8), que no está en el seed. La base cargada el 1-dic ya deja los contadores de 7 y 30 días con datos el 2-dic. Solo si la base se rompe: `npm run db:reset` (se pierde @interbank).
   ```bash
   DEMO_FRONTEND_PORT=4322 npm run demo:tunnel
   ```
4. El script imprime `ok login demo` y **"Comparte esta URL"**. Abrir esa URL en dos ventanas (una normal y una privada) y entrar en cada una con una cuenta distinta antes de empezar.
5. Dejar abiertas también, en una pestaña aparte, las capturas de `frontend/test-results` o de esta guía como plan B.

## Preparar los datos reales (una vez, antes de la demo)

Con `ADAPTER_INGESTION=real` en `backend/.env` (ADR-010):

1. Entrar como `admin@sponcer.test` (enlace mágico desde Mailpit, en la PC) y abrir **Administración › Activos** (`/admin/perfiles`).
2. **Retirar todos los ficticios** (borra también las campañas, cotizaciones y chats de demo).
3. **Carga masiva:** pegar los @handles reales, uno por línea, con su rol (`@handle, marca` o `@handle, influencer`). Revisar el motivo de los rechazados.
4. **Asignar** (simulación) 2 marcas a las cuentas Empresa y 2 influencers a las cuentas Influencer:

| Cuenta demo | Tipo | Asignar |
|---|---|---|
| `demo@sponcer.local` | Empresa | 1 marca real |
| `usuario2@sponcer.local` | Empresa | 1 marca real |
| `demo-influencer@sponcer.local` | Influencer | 1 influencer real |
| `usuario1@sponcer.local` | Influencer | 1 influencer real |

Toda asignación muestra "Simulación de demo · no verificado por el titular". Las campañas, cotizaciones y chats se crean en vivo durante la demo.

## Recorrido

| # | Cuenta | Qué mostrar | Qué decir |
|---|---|---|---|
| 1 | — | Portada | "Sponcer conecta empresas con influencers de Instagram usando sus datos públicos y un matching explicable." |
| 2 | Usuario nuevo (opcional) | `/registro`: tipo Empresa, RUC con validación en vivo, consentimiento | "La empresa puede ser persona natural o jurídica; validamos el RUC con el dígito verificador de SUNAT y guardamos el consentimiento (Ley 29733)." |
| 3 | `demo@` (Empresa Andina) | Selector de marcas: @andina.snacks.demo y @rumbo.viajes.demo | "Una empresa administra varias marcas; cada una tiene sus propios matches, cotizaciones y campañas." |
| 4 | `demo@` y `demo-influencer@` | **Descubrir**: tarjetas ordenadas por compatibilidad, motivo del match, filtros; como influencer, la ficha real de @interbank (datos públicos de Instagram) | "El orden sale de la clasificación por nicho con embeddings y de la similitud con la marca, no de un listado manual." |
| 5 | `demo@` | **Campañas → Verano 2027**: avance, cotizaciones en 5 estados, una propuesta abierta | "Las campañas agrupan cotizaciones; aquí se ve el estado de cada una y el monto comprometido." |
| 6 | `demo@` | En la campaña: **Sugeridos** y **Cotizar a varios** (elegir 2, uno con servicio y otro como propuesta abierta) | "Sponcer sugiere influencers según los objetivos de la campaña y permite cotizar a varios a la vez, sin necesidad de match." |
| 7 | `demo@` | **Métricas de campañas**: presupuesto vs. comprometido, tasa de aceptación, alcance estimado | "La empresa mide cada campaña: cuánto comprometió, cuántos aceptaron y a cuántos seguidores llega." |
| 8 | `demo-influencer@` (@sofi) | **Visibilidad**: interesados sin match y visitas de 7 y 30 días; notificaciones sin leer | "Como en LinkedIn, el influencer ve qué marcas se interesaron o visitaron su perfil, aunque no haya match." |
| 9 | `demo-influencer@` | **Cotizaciones**: la de @rumbo.viajes.demo; aceptar o negociar | "El influencer responde desde su panel; cada cambio de estado notifica a la otra parte." |
| 10 | `demo-influencer@` | **Chat** con @rumbo.viajes.demo (en la otra ventana, responder como `demo@`) | "El chat entre partes con match llega en tiempo real." |
| 11 | `demo-influencer@` | **Media kit** de @sofi publicado: abrir `/mediakit/sofi.moda.demo` en una ventana sin sesión | "El influencer puede compartir su media kit fuera de Sponcer; solo con datos públicos y lo que él declaró." |
| 12 | — | GitHub: README, releases, PR con CI y reportes de auditoría | "Trabajamos por fases con auditoría independiente, CI y ramas protegidas; cada release está documentada." |

Si sobra tiempo: `/admin` con `admin@sponcer.test` (enlace mágico desde Mailpit, solo desde la PC) para mostrar exclusiones ARCO, invitaciones y administradores.

## Plan B

| Si falla… | Hacer |
|---|---|
| El túnel no responde o cambia la URL | Seguir en `http://localhost:4322` desde la PC que presenta. |
| El acceso demo da error | `npm run demo:accounts` y reintentar; si persiste, usar el modo simulado: `PUBLIC_API_MODE=mock PUBLIC_AUTH_MODE=mock npm run dev -w frontend`. |
| Supabase no levanta | Modo simulado (arriba): todas las pantallas funcionan con los mismos datos de demo. |
| Los contadores de visibilidad salen en 0 | Las fechas son relativas al último `db:reset`; si pasaron días, `npm run db:reset` (se pierde @interbank). |
| Poca memoria o la PC se pone lenta | Cerrar otros proyectos; no correr pruebas durante la demo. |

## Preguntas probables

- **¿Es legal usar datos de Instagram?** Solo datos públicos de cuentas profesionales, con derecho de exclusión (panel ARCO) y consentimiento versionado al registrarse.
- **¿Qué tan preciso es el matching?** 76,7 % de acierto en el nicho principal y 100 % entre los 3 primeros, medido con perfiles ficticios; falta calibrarlo con cuentas reales.
- **¿Qué falta para producción?** Alojamiento en la nube, correo con dominio propio y calibrar la clasificación con datos reales.
