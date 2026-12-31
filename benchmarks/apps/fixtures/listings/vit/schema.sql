CREATE TABLE bench_listings(id serial primary key,owner integer not null,title text not null,price integer not null,approved boolean not null default false);
