create table if not exists share_reports (
  id bigserial primary key,
  token text not null,
  reason text not null,
  created_at timestamptz not null default now()
);
