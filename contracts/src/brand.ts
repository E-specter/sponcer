/**
 * Marca de la plataforma: única fuente de lo que el usuario ve (ruta de cambio de nombre, ADR-011).
 * Cambiar de nombre = editar este archivo, `npm run brand:apply` y migrar las cuentas demo.
 * Los identificadores internos (paquetes @sponcer/*, project_id de Supabase, repo) no dependen de esto.
 */
export const BRAND = {
  /** Nombre visible en la web, correos, títulos y documentos. */
  name: 'Boostup',
  /** Lema de la portada y de las metaetiquetas. */
  tagline: 'Tu próximo punto en común.',
  /** Prefijo del código que se pega en la bio para reclamar una cuenta (minúsculas, sin espacios). */
  claimPrefix: 'boostup',
  /** Dominio de las cuentas demo (ficticio, no recibe correo). */
  demoDomain: 'boostup.local',
} as const;
export type Brand = typeof BRAND;
