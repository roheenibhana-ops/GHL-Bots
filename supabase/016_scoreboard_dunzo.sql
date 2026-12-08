-- The Dunzo Gutters scoreboard: the same tables and views as the Santa's Lights one (015), under the prefix sbz_.
-- Each company's numbers stay in their own tables, so one can never leak into the other's totals.
do $$
declare t text; v text;
begin
  foreach t in array array['config','events','manual_daily','sale_splits','sales_activity','slips'] loop
    execute format('create table if not exists public.sbz_%s (like public.sbd_%s including all)', t, t);
    execute format('alter table public.sbz_%s enable row level security', t);
  end loop;
  -- Views in the order they depend on each other, rebuilt from the Lights ones with the table names swapped.
  foreach v in array array['sales_credit','sales_daily','daily_totals'] loop
    execute format('create or replace view public.sbz_%s with (security_invoker = true) as %s', v,
      replace(pg_get_viewdef(format('public.sbd_%s', v)::regclass, true), 'sbd_', 'sbz_'));
  end loop;
end $$;
grant all on sbz_events, sbz_sales_activity, sbz_sale_splits, sbz_manual_daily, sbz_config, sbz_slips, sbz_sales_credit, sbz_sales_daily, sbz_daily_totals to service_role;
