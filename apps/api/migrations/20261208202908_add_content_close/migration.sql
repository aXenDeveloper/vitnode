ALTER TABLE "core_roles" ADD COLUMN "allowCloseOwnContent" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "forum_topics" ADD COLUMN "closedAt" timestamp;--> statement-breakpoint
ALTER TABLE "forum_topics" ADD COLUMN "closedBy" integer;--> statement-breakpoint
ALTER TABLE "forum_topics" ADD CONSTRAINT "forum_topics_closedBy_core_users_id_fkey" FOREIGN KEY ("closedBy") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;