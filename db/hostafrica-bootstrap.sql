-- HostAfrica / cPanel MySQL for Note Sync.
-- Create the database in cPanel first. On the Afroclovers account the name
-- follows the other projects: afroclov_NoteSync.
-- Apply this file in phpMyAdmin, or let the Node app apply it on startup.

create table if not exists shared_notes (
  token varchar(80) not null primary key,
  title varchar(200) not null default '',
  body_html mediumtext not null,
  note_date varchar(10) not null default '',
  section varchar(16) not null default 'personal',
  revision int not null default 1,
  updated_at datetime not null default current_timestamp,
  updated_by varchar(40) not null default ''
) engine=innodb default charset=utf8mb4 collate=utf8mb4_unicode_ci;

create table if not exists share_reports (
  id bigint not null auto_increment primary key,
  token varchar(80) not null,
  reason varchar(80) not null,
  created_at datetime not null default current_timestamp,
  key share_reports_token (token)
) engine=innodb default charset=utf8mb4 collate=utf8mb4_unicode_ci;
