CREATE TABLE "core_site_settings" (
	"id" integer PRIMARY KEY DEFAULT 1,
	"overrides" jsonb DEFAULT '{}' NOT NULL,
	"logoFileId" integer,
	"logoDarkFileId" integer,
	"faviconFileId" integer,
	"socialImageFileId" integer,
	"appIcon192FileId" integer,
	"appIcon512FileId" integer,
	"revision" integer DEFAULT 0 NOT NULL,
	"updatedById" integer,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_site_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core_site_settings" ADD CONSTRAINT "core_site_settings_logoFileId_core_files_id_fkey" FOREIGN KEY ("logoFileId") REFERENCES "core_files"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "core_site_settings" ADD CONSTRAINT "core_site_settings_logoDarkFileId_core_files_id_fkey" FOREIGN KEY ("logoDarkFileId") REFERENCES "core_files"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "core_site_settings" ADD CONSTRAINT "core_site_settings_faviconFileId_core_files_id_fkey" FOREIGN KEY ("faviconFileId") REFERENCES "core_files"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "core_site_settings" ADD CONSTRAINT "core_site_settings_socialImageFileId_core_files_id_fkey" FOREIGN KEY ("socialImageFileId") REFERENCES "core_files"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "core_site_settings" ADD CONSTRAINT "core_site_settings_appIcon192FileId_core_files_id_fkey" FOREIGN KEY ("appIcon192FileId") REFERENCES "core_files"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "core_site_settings" ADD CONSTRAINT "core_site_settings_appIcon512FileId_core_files_id_fkey" FOREIGN KEY ("appIcon512FileId") REFERENCES "core_files"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "core_site_settings" ADD CONSTRAINT "core_site_settings_updatedById_core_users_id_fkey" FOREIGN KEY ("updatedById") REFERENCES "core_users"("id") ON DELETE SET NULL;