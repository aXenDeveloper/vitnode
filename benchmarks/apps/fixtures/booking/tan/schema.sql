create table slots(id serial primary key, slot timestamptz not null unique, owner text);
alter table slots enable row level security;
