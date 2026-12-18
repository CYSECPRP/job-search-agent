alter table job_agent.workspaces add column if not exists next_task timestamptz;
alter table job_agent.workspaces add column if not exists lease_id text;
create index if not exists preparation_due on job_agent.workspaces(next_task) where next_task is not null;