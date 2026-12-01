-- Borra notificaciones cuyo payload apunta a perfiles, matches, cotizaciones o mensajes que ya no existen.
create or replace function public.purge_orphan_notifications() returns integer
language sql security invoker set search_path = public as $$
  with gone as (
    delete from public.notifications n
    where exists (
        select 1 from (values ('profileId'), ('targetProfileId')) k(key)
        where n.payload ->> k.key ~* '^[0-9a-f-]{36}$'
          and not exists (select 1 from public.profiles p where p.id = (n.payload ->> k.key)::uuid))
      or (n.payload ->> 'matchId' ~* '^[0-9a-f-]{36}$'
          and not exists (select 1 from public.matches m where m.id = (n.payload ->> 'matchId')::uuid))
      or (n.payload ->> 'quoteId' ~* '^[0-9a-f-]{36}$'
          and not exists (select 1 from public.quotes q where q.id = (n.payload ->> 'quoteId')::uuid))
      or (n.payload ->> 'messageId' ~* '^[0-9a-f-]{36}$'
          and not exists (select 1 from public.messages s where s.id = (n.payload ->> 'messageId')::uuid))
    returning 1)
  select count(*)::int from gone;
$$;
revoke all on function public.purge_orphan_notifications() from public, anon, authenticated;
grant execute on function public.purge_orphan_notifications() to service_role;
