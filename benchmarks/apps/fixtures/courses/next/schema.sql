create table courses(id serial primary key,title text not null,body text not null);
create table progress(course integer references courses(id),member uuid,
  done boolean not null default false,primary key(course,member));
alter table courses enable row level security;
alter table progress enable row level security;
