-- Revisión manual de cuentas públicas no profesionales (ADR-011).
-- RLS activo y sin políticas: solo la service role del backend la lee o escribe.
create table public.ingestion_reviews (
  id uuid primary key default gen_random_uuid(),
  ig_handle text not null,
  role text not null check (role in ('creator', 'brand')),
  reason text not null default 'not_professional' check (reason in ('not_professional')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  snapshot jsonb not null,
  requested_by text not null,
  decided_by text,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
-- Una sola revisión pendiente por handle.
create unique index ingestion_reviews_pending_handle on public.ingestion_reviews (ig_handle)
  where status = 'pending';
create index ingestion_reviews_status_created on public.ingestion_reviews (status, created_at desc);
alter table public.ingestion_reviews enable row level security;
