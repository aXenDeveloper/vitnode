ALTER TABLE "core_content_submissions" ADD COLUMN "requestedPublishAt" timestamp;--> statement-breakpoint
ALTER TABLE "core_content_submissions" ADD COLUMN "requestedTimeZone" varchar(64);--> statement-breakpoint
ALTER TABLE "core_content_schedules" ADD COLUMN "origin" varchar(16) DEFAULT 'staff' NOT NULL;--> statement-breakpoint
ALTER TABLE "core_content_schedules" ADD COLUMN "ownerId" integer;--> statement-breakpoint
ALTER TABLE "core_content_schedules" ADD COLUMN "timeZone" varchar(64);--> statement-breakpoint
ALTER TABLE "core_content_schedules" ADD COLUMN "itemVersion" integer;--> statement-breakpoint
ALTER TABLE "core_content_schedules" ADD COLUMN "containerId" integer;--> statement-breakpoint
ALTER TABLE "core_content_schedules" ADD COLUMN "submissionId" integer;--> statement-breakpoint
ALTER TABLE "core_content_schedules" ADD COLUMN "holdReason" varchar(32);--> statement-breakpoint
ALTER TABLE "core_content_schedules" ADD COLUMN "heldAt" timestamp;--> statement-breakpoint
ALTER TABLE "core_roles" ADD COLUMN "allowScheduleOwnContent" boolean DEFAULT false NOT NULL;--> statement-breakpoint
DROP INDEX "core_content_schedules_active_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "core_content_schedules_active_unique" ON "core_content_schedules" ("contentTypeId","itemId","action") WHERE status in ('pending', 'held');--> statement-breakpoint
CREATE INDEX "core_content_schedules_owner_idx" ON "core_content_schedules" ("ownerId","status");--> statement-breakpoint
ALTER TABLE "core_content_schedules" ADD CONSTRAINT "core_content_schedules_ownerId_core_users_id_fkey" FOREIGN KEY ("ownerId") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;