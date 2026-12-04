-- Phone calls from Quo, in and out, and the sales manager's grade for each sales call against the playbook.
create table if not exists public.call_grades (
  id text primary key,
  at timestamptz not null,
  day date not null,            -- the day in Sacramento
  direction text not null,
  status text not null,         -- talked, short, missed, voicemail, noanswer, ai
  duration int not null default 0,
  phone text,
  who text,
  line text,
  graded boolean not null default false,
  score int,
  grade text,
  card text,
  about text,
  body jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists call_grades_day on public.call_grades (day, at);
create index if not exists call_grades_at on public.call_grades (at);
alter table public.call_grades enable row level security;
grant all on public.call_grades to service_role;
