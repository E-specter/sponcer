-- Complementos finales: media kit público (RF-17) y avisos de visibilidad.
alter table public.profiles add column media_kit_public boolean not null default false;

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('match_created', 'quote_status_changed', 'message_received', 'interest_received', 'profile_viewed'));
