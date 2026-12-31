CREATE TABLE bench_tickets(id serial primary key,owner integer not null,title text not null,closed boolean not null default false,"replyCount" integer not null default 0);
CREATE TABLE bench_replies(id serial primary key,ticket integer references bench_tickets(id),author integer,staff boolean not null,body text not null);
