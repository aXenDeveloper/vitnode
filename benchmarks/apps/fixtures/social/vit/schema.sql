CREATE TABLE bench_posts(id serial primary key,body text not null,hidden boolean not null default false,comments jsonb not null default '[]',votes jsonb not null default '[]');
CREATE TABLE bench_feed(id serial primary key,author integer not null,body text not null,hidden boolean default false not null,likes integer not null default 0,comments integer not null default 0);
CREATE TABLE bench_feed_likes(post int,member int,primary key(post,member));
CREATE TABLE bench_feed_comments(id serial primary key,post int,author int,body text);
