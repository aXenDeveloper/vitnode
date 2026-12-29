CREATE TABLE "hr_audit" (
	"id" serial PRIMARY KEY,
	"at" timestamp DEFAULT now() NOT NULL,
	"actor" integer NOT NULL,
	"action" text NOT NULL,
	"subject" text NOT NULL,
	"snapshot" jsonb
);
--> statement-breakpoint
ALTER TABLE "hr_audit" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "hr_config" (
	"id" integer PRIMARY KEY,
	"revision" integer NOT NULL,
	"data" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hr_config" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "hr_leaves" (
	"id" text PRIMARY KEY,
	"year" integer NOT NULL,
	"data" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hr_leaves" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "hr_months" (
	"month" text PRIMARY KEY,
	"data" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hr_months" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "hr_people" (
	"id" text PRIMARY KEY,
	"userId" integer UNIQUE,
	"profile" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hr_people" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "hr_leave_year" ON "hr_leaves" ("year");--> statement-breakpoint
ALTER TABLE "hr_people" ADD CONSTRAINT "hr_people_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE SET NULL;