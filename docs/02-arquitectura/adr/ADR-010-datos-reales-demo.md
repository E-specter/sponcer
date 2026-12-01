---
responsable: Eduard
estado: aprobado
ultima_actualizacion: 2026-12-01
---

# ADR-010: Datos reales para la demo y gestión de activos (F9)

## Contexto

Tras revisar v1.5.0, el equipo pidió que la demostración use solo datos reales de Instagram para mostrar que el scraper funciona, y un panel para cargar @handles y gestionar los perfiles. No es un despliegue de producción: es una demo académica local.

## Decisiones (aprobadas por Eduard el 2026-12-01)

1. **Todo real:** el admin retira en bloque los perfiles ficticios (fixtures), con o sin dueño, y carga cuentas reales públicas y profesionales con la ingesta real (ADR-001: filtro de cuentas profesionales, exclusiones ARCO).
2. **Asignación simulada:** para mostrar los flujos completos, un admin asigna un perfil real a una cuenta demo **sin verificación del titular**. El perfil queda con `simulated_claim = true` y la interfaz muestra siempre "Simulación de demo · no verificado por el titular" en la ficha y en las tarjetas. No se precargan mensajes, cotizaciones ni campañas a nombre de marcas o personas reales: las interacciones las hace el equipo en vivo.
3. **Cuentas demo:** 4 cuentas, 2 Empresa y 2 Influencer, a las que se asignan los perfiles reales; el registro y el login reales se muestran en vivo con una cuenta nueva.
4. **Panel de activos:** carga masiva de @handles con resultado por handle, inventario con filtros (real o ficticio, rol, dueño), actualizar desde Instagram, retirar (como exclusión ARCO) y consumo de Apify del mes.
5. **La ficha muestra las publicaciones recientes ingeridas** (texto, interacción y fecha), no solo los contadores.

## Consecuencias

- La demo deja de tener campañas, cotizaciones y chats precargados: se crean en vivo.
- Si un titular real pide su exclusión, se aplica de inmediato desde el panel.
- La asignación simulada no debe existir fuera de la demo: es una acción solo de administradores y queda marcada en la base de datos.
