CREATE TABLE "forum_reply_templates" (
	"forumId" integer PRIMARY KEY,
	"version" integer NOT NULL,
	"items" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "forum_reply_templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "forum_reply_templates" ADD CONSTRAINT "forum_reply_templates_forumId_core_content_containers_id_fkey" FOREIGN KEY ("forumId") REFERENCES "core_content_containers"("id") ON DELETE CASCADE;