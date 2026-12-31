create table slots(id serial primary key, slot timestamptz not null unique, holder uuid);
alter table slots enable row level security;
