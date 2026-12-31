create table posts(id serial primary key,body text not null,hidden boolean not null default false,
  comments jsonb not null default '[]',fans uuid[] not null default '{}');
alter table posts enable row level security;
