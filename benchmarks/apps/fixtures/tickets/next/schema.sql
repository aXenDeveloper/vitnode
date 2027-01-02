create table tickets(id serial primary key,owner uuid not null,title text not null,
  closed boolean not null default false,replies jsonb not null default '[]');
alter table tickets enable row level security;
