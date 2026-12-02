import { BRAND } from '@sponcer/contracts';

/** Cuentas sembradas para la demo pública (ADR-007, ADR-009). La contraseña vive solo en el servidor (DEMO_PASSWORD). */
export const DEMO_ACCOUNTS = [
  { email: `demo@${BRAND.demoDomain}`, label: 'Empresa demo (2 marcas)' },
  { email: `demo-influencer@${BRAND.demoDomain}`, label: 'Influencer demo' },
  { email: `usuario1@${BRAND.demoDomain}`, label: 'Usuario 1 (Influencer)' },
  { email: `usuario2@${BRAND.demoDomain}`, label: 'Usuario 2 (Empresa)' },
  { email: `usuario3@${BRAND.demoDomain}`, label: 'Usuario 3 (Influencer)' },
  { email: `usuario4@${BRAND.demoDomain}`, label: 'Usuario 4 (Empresa)' },
] as const;

export const isDemoEmail = (email: string): boolean => DEMO_ACCOUNTS.some((a) => a.email === email);
