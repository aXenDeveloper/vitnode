CREATE TABLE "course_attempts" (
	"id" serial PRIMARY KEY,
	"enrollmentId" integer NOT NULL,
	"itemId" varchar(128) NOT NULL,
	"requestId" varchar(80) NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"work" jsonb NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "course_attempts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "course_courses" (
	"id" serial PRIMARY KEY,
	"authorId" integer,
	"draft" jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"publishedVersion" integer DEFAULT 0 NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "course_courses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "course_enrollments" (
	"id" serial PRIMARY KEY,
	"courseId" integer NOT NULL,
	"version" integer NOT NULL,
	"userId" integer NOT NULL,
	"assigned" boolean DEFAULT false NOT NULL,
	"revoked" boolean DEFAULT false NOT NULL,
	"extraSeconds" integer DEFAULT 0 NOT NULL,
	"percent" smallint DEFAULT 0 NOT NULL,
	"progress" jsonb NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "course_enrollments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "course_releases" (
	"courseId" integer,
	"version" integer,
	"content" jsonb NOT NULL,
	"publishedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "course_releases_pkey" PRIMARY KEY("courseId","version")
);
--> statement-breakpoint
ALTER TABLE "course_releases" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "course_attempts_history_idx" ON "course_attempts" ("enrollmentId","id");--> statement-breakpoint
CREATE UNIQUE INDEX "course_attempts_start_idx" ON "course_attempts" ("enrollmentId","requestId");--> statement-breakpoint
CREATE UNIQUE INDEX "course_attempts_active_idx" ON "course_attempts" ("enrollmentId","itemId") WHERE "active";--> statement-breakpoint
CREATE UNIQUE INDEX "course_enrollments_member_idx" ON "course_enrollments" ("userId","courseId");--> statement-breakpoint
CREATE INDEX "course_enrollments_report_idx" ON "course_enrollments" ("courseId","id");--> statement-breakpoint
ALTER TABLE "course_attempts" ADD CONSTRAINT "course_attempts_enrollmentId_course_enrollments_id_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "course_enrollments"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "course_courses" ADD CONSTRAINT "course_courses_authorId_core_users_id_fkey" FOREIGN KEY ("authorId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "course_enrollments" ADD CONSTRAINT "course_enrollments_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "course_enrollments" ADD CONSTRAINT "course_enrollments_Rb6oOxPwqa9u_fkey" FOREIGN KEY ("courseId","version") REFERENCES "course_releases"("courseId","version") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "course_releases" ADD CONSTRAINT "course_releases_courseId_course_courses_id_fkey" FOREIGN KEY ("courseId") REFERENCES "course_courses"("id") ON DELETE CASCADE;