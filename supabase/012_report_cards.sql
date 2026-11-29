-- Report cards: the paper Gutter Health Report Card, read from CompanyCam photos into structured data.
create table if not exists public.report_cards (
  id text primary key,
  project_id text not null,
  project_name text,
  address text,
  front jsonb,
  back jsonb,
  card jsonb not null default '{}'::jsonb,
  flags jsonb not null default '[]'::jsonb,
  status text not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists report_cards_project on public.report_cards (project_id, created_at desc);
alter table public.report_cards enable row level security;
grant all on public.report_cards to service_role;
-- The facts a person fills in to price a card (stories, home and roof size, access, plan).
alter table public.report_cards add column if not exists quote_facts jsonb not null default '{}'::jsonb;
-- Job photos chosen for the customer report: each labelled by part of the home and kind of shot.
alter table public.report_cards add column if not exists job_photos jsonb not null default '[]'::jsonb;
