CREATE TABLE "core_content_activity" (
	"id" bigserial PRIMARY KEY,
	"contentTypeId" varchar(100) NOT NULL,
	"itemId" varchar(64) NOT NULL,
	"pluginId" varchar(255) NOT NULL,
	"action" varchar(64) NOT NULL,
	"actorId" integer,
	"data" jsonb DEFAULT '{}' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_content_activity" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "core_content_activity_item_idx" ON "core_content_activity" ("contentTypeId","itemId","createdAt");--> statement-breakpoint
CREATE INDEX "core_content_activity_actor_idx" ON "core_content_activity" ("actorId");--> statement-breakpoint
ALTER TABLE "core_content_activity" ADD CONSTRAINT "core_content_activity_actorId_core_users_id_fkey" FOREIGN KEY ("actorId") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;