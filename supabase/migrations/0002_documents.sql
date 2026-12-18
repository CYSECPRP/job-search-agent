create table if not exists job_agent.documents (
  owner text references job_agent.workspaces(owner) on delete cascade,
  digest text not null,
  bytes bytea not null check (octet_length(bytes) between 5 and 2000000),
  primary key (owner, digest)
);
alter table job_agent.documents enable row level security;
drop policy if exists private_document on job_agent.documents;
create policy private_document on job_agent.documents for all to job_agent_user
  using (owner = current_setting('job_agent.owner',true))
  with check (owner = current_setting('job_agent.owner',true));
grant select, insert, delete on job_agent.documents to job_agent_user;