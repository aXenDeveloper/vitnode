CREATE TABLE bench_courses(id serial primary key, title text not null,body text not null);
CREATE TABLE bench_enrollments(course integer references bench_courses(id),learner integer,completed boolean not null default false,primary key(course,learner));
