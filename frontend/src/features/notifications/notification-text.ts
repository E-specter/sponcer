import type { Notification } from '@sponcer/contracts';

const STATIC_TEXT: Partial<Record<Notification['kind'], string>> = {
  match_created: 'Tienes un nuevo match',
  quote_status_changed: 'Una cotización cambió de estado',
  message_received: 'Tienes un mensaje nuevo',
};

/** Texto de la notificación; en visibilidad nombra al perfil si el payload trae `handle`. */
export function textFor(n: Notification): string {
  const who = n.payload.handle ? `@${n.payload.handle}` : 'Un perfil';
  if (n.kind === 'interest_received') return `${who} se interesó en tu perfil`;
  if (n.kind === 'profile_viewed') return `${who} visitó tu perfil`;
  return STATIC_TEXT[n.kind] ?? 'Tienes una notificación';
}

export function hrefFor(n: Notification): string {
  if (n.kind === 'quote_status_changed') return '/panel/cotizaciones';
  if (n.kind === 'interest_received' || n.kind === 'profile_viewed') return '/visibilidad';
  return n.payload.matchId ? `/mensajes/${n.payload.matchId}` : '/panel/matches';
}
