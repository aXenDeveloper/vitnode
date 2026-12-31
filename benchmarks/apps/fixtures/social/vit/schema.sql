CREATE TABLE bench_posts(id serial primary key,body text not null,hidden boolean not null default false,comments jsonb not null default '[]',votes jsonb not null default '[]');
