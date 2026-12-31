CREATE TABLE bench_listings(id serial primary key,owner integer not null,title text not null,price integer not null,approved boolean not null default false);
CREATE TABLE bench_classifieds(id serial primary key,owner integer not null,title text not null,price integer not null,approved boolean default false not null);
