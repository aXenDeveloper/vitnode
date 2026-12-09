CREATE TABLE "core_site_navigation" (
	"id" integer PRIMARY KEY DEFAULT 1,
	"document" jsonb,
	"revision" integer DEFAULT 0 NOT NULL,
	"updatedById" integer,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_site_navigation" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core_site_navigation" ADD CONSTRAINT "core_site_navigation_updatedById_core_users_id_fkey" FOREIGN KEY ("updatedById") REFERENCES "core_users"("id") ON DELETE SET NULL;