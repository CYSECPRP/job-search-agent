create table if not exists job_agent.telegram (
  owner text primary key references job_agent.workspaces(owner) on delete cascade,
  peer text unique,
  pairing text unique,
  expires timestamptz,
  channels text[] not null default '{}',
  alerts boolean not null default true
);
alter table job_agent.telegram enable row level security;
drop policy if exists private_telegram on job_agent.telegram;
create policy private_telegram on job_agent.telegram for all to job_agent_user
  using (owner = current_setting('job_agent.owner',true))
  with check (owner = current_setting('job_agent.owner',true));
grant select, insert, update, delete on job_agent.telegram to job_agent_user;