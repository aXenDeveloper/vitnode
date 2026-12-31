create table ads(id serial primary key, owner text not null, title text not null,
  price integer not null check(price>0), approved boolean not null default false);
alter table ads enable row level security;
