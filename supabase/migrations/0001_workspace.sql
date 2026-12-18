create schema if not exists job_agent;
revoke all on schema job_agent from public;
do $$
begin
  if not exists (select from pg_roles where rolname = 'job_agent_user') then
    create role job_agent_user nologin nobypassrls;
  end if;
end $$;
grant job_agent_user to current_user;
grant usage on schema job_agent to job_agent_user;

create table if not exists job_agent.workspaces (
  owner text primary key,
  revision integer not null default 0,
  payload jsonb not null,
  next_scan timestamptz,
  lease_until timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists workspace_due on job_agent.workspaces(next_scan) where next_scan is not null;
alter table job_agent.workspaces enable row level security;
drop policy if exists private_workspace on job_agent.workspaces;
create policy private_workspace on job_agent.workspaces for all to job_agent_user
  using (owner = current_setting('job_agent.owner',true))
  with check (owner = current_setting('job_agent.owner',true));
grant select, insert, update, delete on job_agent.workspaces to job_agent_user;

create table if not exists job_agent.usage (
  bucket text primary key,
  amount integer not null check(amount >= 0),
  expires timestamptz not null
);
create index if not exists usage_expiry on job_agent.usage(expires);