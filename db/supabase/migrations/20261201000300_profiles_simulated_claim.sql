-- F9 (ADR-010): perfil real asignado por un administrador a una cuenta demo sin verificación del titular.
-- La tabla ya tiene RLS activo; la columna hereda sus políticas.
alter table public.profiles add column simulated_claim boolean not null default false;
