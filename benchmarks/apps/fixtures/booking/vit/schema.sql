CREATE TABLE bench_slots(id serial primary key, slot timestamptz not null unique, owner integer);
