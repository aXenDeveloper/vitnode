CREATE TABLE "course_categories" (
	"id" serial PRIMARY KEY,
	"name" varchar(100) NOT NULL,
	"parentId" integer,
	"roleIds" jsonb NOT NULL,
	"description" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "course_categories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "course_instructors" (
	"courseId" integer,
	"userId" integer,
	"role" varchar(16) NOT NULL,
	CONSTRAINT "course_instructors_pkey" PRIMARY KEY("courseId","userId")
);
--> statement-breakpoint
ALTER TABLE "course_instructors" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "course_reviews" (
	"courseId" integer,
	"userId" integer,
	"rating" smallint NOT NULL,
	"body" text NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "course_reviews_pkey" PRIMARY KEY("courseId","userId")
);
--> statement-breakpoint
ALTER TABLE "course_reviews" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "course_materials" (
	"id" serial PRIMARY KEY,
	"courseId" integer NOT NULL,
	"version" integer NOT NULL,
	"lessonId" varchar(80) NOT NULL,
	"name" varchar(200) NOT NULL,
	"mime" varchar(100) NOT NULL,
	"size" integer NOT NULL,
	"payload" bytea NOT NULL
);
--> statement-breakpoint
ALTER TABLE "course_materials" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE UNIQUE INDEX "course_categories_path_idx" ON "course_categories" (coalesce("parentId",0),lower("name"));--> statement-breakpoint
CREATE INDEX "course_instructors_user_idx" ON "course_instructors" ("userId","courseId");--> statement-breakpoint
CREATE INDEX "course_reviews_visibility_idx" ON "course_reviews" ("courseId","published","updatedAt");--> statement-breakpoint
CREATE INDEX "course_materials_release_idx" ON "course_materials" ("courseId","version","lessonId");--> statement-breakpoint
ALTER TABLE "course_instructors" ADD CONSTRAINT "course_instructors_courseId_course_courses_id_fkey" FOREIGN KEY ("courseId") REFERENCES "course_courses"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "course_instructors" ADD CONSTRAINT "course_instructors_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "course_reviews" ADD CONSTRAINT "course_reviews_courseId_course_courses_id_fkey" FOREIGN KEY ("courseId") REFERENCES "course_courses"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "course_reviews" ADD CONSTRAINT "course_reviews_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "course_materials" ADD CONSTRAINT "course_materials_5DVedLCukHaH_fkey" FOREIGN KEY ("courseId","version") REFERENCES "course_releases"("courseId","version") ON DELETE CASCADE;