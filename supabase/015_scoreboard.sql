-- The scoreboard, inside the app. Same shapes as the standalone scoreboard so the numbers can be checked against it.
create table if not exists sbd_events (
  id uuid primary key default gen_random_uuid(),
  stage text not null check (stage in ('request','lead','quote','sold','installed','payment')),
  value numeric not null default 0,
  source text,
  external_id text,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  client_id text,
  status text not null default 'active',
  labor_cost numeric not null default 0,
  material_cost numeric not null default 0,
  expense_cost numeric not null default 0,
  labor_hours numeric not null default 0,
  labor_hours_unrated numeric not null default 0,
  labor_hours_per_person numeric not null default 0,
  returning_customer boolean,
  lead_source text,
  original_source text,
  appointment_at timestamptz,
  client_name text,
  client_url text,
  job_kind text,
  product text,
  quote_status text,
  unique (external_id, stage)
);
create index if not exists sbd_events_occurred_idx on sbd_events (occurred_at);
create index if not exists sbd_events_client_idx on sbd_events (client_id);

create table if not exists sbd_sales_activity (
  external_id text not null,
  stage text not null,
  salesperson text,
  value numeric not null default 0,
  occurred_at timestamptz not null,
  status text not null default 'active',
  updated_at timestamptz not null default now(),
  primary key (external_id, stage)
);
create index if not exists sbd_sales_activity_occurred_idx on sbd_sales_activity (occurred_at);

create table if not exists sbd_sale_splits (
  external_id text not null,
  salesperson text not null,
  share numeric not null,
  primary key (external_id, salesperson)
);

create table if not exists sbd_manual_daily (
  date date primary key,
  labor numeric not null default 0,
  reviews integer not null default 0,
  updated_by text,
  updated_at timestamptz not null default now()
);

-- Everything else the scoreboard keeps by hand (goals and settings, sales people, pay, budgets, payroll, last season ...),
-- one row per table of the old scoreboard, as JSON. Small, and edited rarely.
create table if not exists sbd_config (
  key text primary key,
  body jsonb not null,
  updated_at timestamptz not null default now()
);

alter table sbd_events enable row level security;
alter table sbd_sales_activity enable row level security;
alter table sbd_sale_splits enable row level security;
alter table sbd_manual_daily enable row level security;
alter table sbd_config enable row level security;

create or replace view sbd_sales_credit with (security_invoker = true) as
  select sa.external_id, sa.stage, coalesce(sp.salesperson, sa.salesperson) as salesperson,
    sa.value * coalesce(sp.share, 1) as value, coalesce(sp.share, 1) as share, sa.occurred_at, sa.status
  from sbd_sales_activity sa
  left join sbd_sale_splits sp on sa.stage = 'sold' and sp.external_id = sa.external_id;

create or replace view sbd_sales_daily with (security_invoker = true) as
  select (occurred_at at time zone 'America/Los_Angeles')::date as date,
    coalesce(nullif(trim(salesperson), ''), 'Unassigned') as salesperson,
    count(*) filter (where stage = 'quote') as quotes,
    coalesce(sum(share) filter (where stage = 'sold'), 0) as jobs_sold,
    coalesce(sum(value) filter (where stage = 'sold'), 0) as revenue_sold,
    count(*) filter (where stage = 'installed') as jobs_completed,
    coalesce(sum(value) filter (where stage = 'installed'), 0) as revenue_completed
  from sbd_sales_credit where status = 'active'
  group by 1, 2;

create or replace view sbd_daily_totals with (security_invoker = true) as
  with e as (
    select *, (select (body->>'labor_hourly_rate')::numeric from sbd_config where key = 'settings') as rate
    from sbd_events where status = 'active'
  ), ev as (
    select (occurred_at at time zone 'America/Los_Angeles')::date as date,
      count(*) filter (where stage = 'lead') as leads,
      count(*) filter (where stage = 'quote') as quotes,
      count(*) filter (where stage = 'sold') as jobs_sold,
      coalesce(sum(value) filter (where stage = 'sold'), 0) as revenue_sold,
      coalesce(sum(value) filter (where stage = 'installed'), 0) as revenue_installed,
      coalesce(sum(labor_cost + labor_hours_unrated * coalesce(rate, 0)) filter (where stage = 'installed'), 0) as labor,
      coalesce(sum(material_cost) filter (where stage = 'installed'), 0) as materials,
      coalesce(sum(expense_cost) filter (where stage = 'installed'), 0) as expenses,
      count(*) filter (where stage = 'request') as requests,
      coalesce(sum(value) filter (where stage = 'installed' and ((labor_cost + material_cost + expense_cost) > 0 or (labor_hours_unrated > 0 and coalesce(rate, 0) > 0))), 0) as revenue_costed,
      coalesce(sum(labor_hours) filter (where stage = 'installed'), 0) as labor_hours,
      coalesce(sum(labor_cost) filter (where stage = 'installed'), 0) as labor_actual,
      coalesce(sum(value) filter (where stage = 'payment'), 0) as payments,
      count(*) filter (where stage = 'sold' and returning_customer) as jobs_sold_returning,
      count(*) filter (where stage = 'sold' and returning_customer is not null) as jobs_sold_known,
      coalesce(sum(value) filter (where stage = 'sold' and returning_customer), 0) as revenue_sold_returning,
      coalesce(sum(value) filter (where stage = 'sold' and returning_customer is not null), 0) as revenue_sold_known,
      coalesce(sum(labor_hours_unrated) filter (where stage = 'installed'), 0) as labor_hours_unrated
    from e group by 1
  )
  select coalesce(ev.date, m.date) as date,
    coalesce(ev.leads, 0)::int as leads, coalesce(ev.quotes, 0)::int as quotes, coalesce(ev.jobs_sold, 0)::int as jobs_sold,
    coalesce(ev.revenue_sold, 0) as revenue_sold, coalesce(ev.revenue_installed, 0) as revenue_installed,
    coalesce(ev.labor, 0) as labor, coalesce(m.reviews, 0) as reviews,
    coalesce(ev.materials, 0) as materials, coalesce(ev.expenses, 0) as expenses, coalesce(ev.requests, 0)::int as requests,
    coalesce(ev.revenue_costed, 0) as revenue_costed, coalesce(ev.labor_hours, 0) as labor_hours, coalesce(ev.labor_actual, 0) as labor_actual,
    coalesce(ev.payments, 0) as payments,
    coalesce(ev.jobs_sold_returning, 0)::int as jobs_sold_returning, coalesce(ev.jobs_sold_known, 0)::int as jobs_sold_known,
    coalesce(ev.revenue_sold_returning, 0) as revenue_sold_returning, coalesce(ev.revenue_sold_known, 0) as revenue_sold_known,
    coalesce(ev.labor_hours_unrated, 0) as labor_hours_unrated
  from ev full join sbd_manual_daily m on m.date = ev.date;

grant all on sbd_events, sbd_sales_activity, sbd_sale_splits, sbd_manual_daily, sbd_config, sbd_sales_credit, sbd_sales_daily, sbd_daily_totals to service_role;

create table if not exists sbd_slips (
  id uuid primary key default gen_random_uuid(),
  employee text not null,
  slip_date date not null,
  note text not null default '',
  created_at timestamptz not null default now(),
  created_by text,
  external_id text unique
);
alter table sbd_slips enable row level security;
grant all on sbd_slips to service_role;
