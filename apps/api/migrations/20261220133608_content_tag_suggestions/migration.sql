ALTER TABLE "core_roles" ADD COLUMN "allowSuggestTags" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "core_tags" ADD COLUMN "recommended" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "core_tags" ADD COLUMN "roleIds" integer[];--> statement-breakpoint
CREATE INDEX "core_tags_created_by_pending_idx" ON "core_tags" ("createdBy") WHERE "status" = 'pending';