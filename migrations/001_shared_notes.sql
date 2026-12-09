create table if not exists shared_notes (
  token text primary key,
  title text not null default '',
  body_html text not null default '',
  note_date text not null default '',
  section text not null default 'personal',
  revision integer not null default 1,
  updated_at timestamptz not null default now(),
  updated_by text not null default ''
);
