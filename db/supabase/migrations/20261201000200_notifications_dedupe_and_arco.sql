-- FIN-M1: un solo aviso interest_received por (destinatario, actor, destino); la inserción pierde la carrera sin error.
delete from public.notifications n
 using public.notifications d
 where n.kind = 'interest_received' and d.kind = 'interest_received'
   and n.user_id = d.user_id
   and n.payload->>'profileId' = d.payload->>'profileId'
   and n.payload->>'targetProfileId' = d.payload->>'targetProfileId'
   and (n.created_at, n.id) > (d.created_at, d.id);

create unique index notifications_interest_received_uniq
  on public.notifications (user_id, (payload->>'profileId'), (payload->>'targetProfileId'))
  where kind = 'interest_received';
