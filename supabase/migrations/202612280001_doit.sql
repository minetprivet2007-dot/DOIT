supabase/migrations/202612280001_doit.sql ==========
-- Применить в тестовой базе. Имена DOIT изолированы от старых таблиц.
begin;
create table if not exists public.doit_workspaces (
  owner text primary key check(owner ~ '^[0-9]{1,18}$'),
  revision integer not null check (revision>0),
  projects jsonb not null check (jsonb_typeof(projects)='array' and jsonb_array_length(projects)<=20),
  modified timestamptz not null default now()
);
create table if not exists public.doit_leads (
  owner text not null,
  id text not null,
  created_at timestamptz not null default now(),
  data jsonb not null,
  primary key (owner,id)
);
create table if not exists public.doit_counters (
  bucket text primary key,
  started timestamptz not null,
  hits integer not null
);
alter table public.doit_workspaces enable row level security;
alter table public.doit_leads enable row level security;
alter table public.doit_counters enable row level security;
revoke all on public.doit_workspaces,public.doit_leads,public.doit_counters from public,anon,authenticated;
grant select,insert,update on public.doit_workspaces,public.doit_leads,public.doit_counters to service_role;
-- Одно окно в минуту. Число одновременных запросов не меняет лимит.
create or replace function public.doit_allow(p_bucket text,p_limit integer) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare used integer;
begin
  insert into public.doit_counters as c(bucket,started,hits) values (p_bucket,now(),1)
  on conflict (bucket) do update set
    hits=case when c.started<=now()-interval '1 minute' then 1 else least(c.hits+1,p_limit+1) end,
    started=case when c.started<=now()-interval '1 minute' then now() else c.started end
  returning hits into used;
  return used<=p_limit;
end;
$$;
revoke execute on function public.doit_allow(text,integer) from public,anon,authenticated;
grant execute on function public.doit_allow(text,integer) to service_role;
commit;
