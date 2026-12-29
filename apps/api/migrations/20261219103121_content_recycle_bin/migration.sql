CREATE TABLE "core_content_trash" (
	"id" serial PRIMARY KEY,
	"operationId" uuid NOT NULL,
	"pluginId" varchar(255) NOT NULL,
	"contentTypeId" varchar(100) NOT NULL,
	"itemId" varchar(64) NOT NULL,
	"containerDefinitionId" varchar(100),
	"containerId" integer,
	"parentContentTypeId" varchar(100),
	"parentItemId" varchar(64),
	"title" varchar(255) DEFAULT '' NOT NULL,
	"priorState" jsonb NOT NULL,
	"reason" varchar(500),
	"trashedBy" integer,
	"trashedAt" timestamp DEFAULT now() NOT NULL,
	"expiresAt" timestamp NOT NULL,
	"purgeStartedAt" timestamp,
	"purgeAttempts" integer DEFAULT 0 NOT NULL,
	"purgeError" varchar(100),
	"purgeFailedAt" timestamp
);
--> statement-breakpoint
ALTER TABLE "core_content_trash" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "blog_comments" ADD COLUMN "trashedAt" timestamp;--> statement-breakpoint
ALTER TABLE "blog_comments" ADD COLUMN "trashedBy" integer;--> statement-breakpoint
ALTER TABLE "blog_comments" ADD COLUMN "trashExpiresAt" timestamp;--> statement-breakpoint
ALTER TABLE "blog_comments" ADD COLUMN "trashOperationId" uuid;--> statement-breakpoint
ALTER TABLE "blog_posts" ADD COLUMN "trashedAt" timestamp;--> statement-breakpoint
ALTER TABLE "blog_posts" ADD COLUMN "trashedBy" integer;--> statement-breakpoint
ALTER TABLE "blog_posts" ADD COLUMN "trashExpiresAt" timestamp;--> statement-breakpoint
ALTER TABLE "blog_posts" ADD COLUMN "trashOperationId" uuid;--> statement-breakpoint
ALTER TABLE "forum_comments" ADD COLUMN "trashedAt" timestamp;--> statement-breakpoint
ALTER TABLE "forum_comments" ADD COLUMN "trashedBy" integer;--> statement-breakpoint
ALTER TABLE "forum_comments" ADD COLUMN "trashExpiresAt" timestamp;--> statement-breakpoint
ALTER TABLE "forum_comments" ADD COLUMN "trashOperationId" uuid;--> statement-breakpoint
ALTER TABLE "forum_topics" ADD COLUMN "trashedAt" timestamp;--> statement-breakpoint
ALTER TABLE "forum_topics" ADD COLUMN "trashedBy" integer;--> statement-breakpoint
ALTER TABLE "forum_topics" ADD COLUMN "trashExpiresAt" timestamp;--> statement-breakpoint
ALTER TABLE "forum_topics" ADD COLUMN "trashOperationId" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "core_content_trash_item_key" ON "core_content_trash" ("contentTypeId","itemId");--> statement-breakpoint
CREATE UNIQUE INDEX "core_content_trash_operation_key" ON "core_content_trash" ("operationId");--> statement-breakpoint
CREATE INDEX "core_content_trash_trashed_at_idx" ON "core_content_trash" ("trashedAt","id");--> statement-breakpoint
CREATE INDEX "core_content_trash_expires_at_idx" ON "core_content_trash" ("expiresAt");--> statement-breakpoint
CREATE INDEX "core_content_trash_type_idx" ON "core_content_trash" ("contentTypeId","trashedAt");--> statement-breakpoint
CREATE INDEX "core_content_trash_container_idx" ON "core_content_trash" ("containerDefinitionId","containerId");--> statement-breakpoint
CREATE INDEX "core_content_trash_parent_idx" ON "core_content_trash" ("parentContentTypeId","parentItemId");--> statement-breakpoint
CREATE INDEX "core_content_trash_trashed_by_idx" ON "core_content_trash" ("trashedBy");--> statement-breakpoint
CREATE INDEX "blog_comments_trashed_at_idx" ON "blog_comments" ("trashedAt");--> statement-breakpoint
CREATE INDEX "blog_comments_trash_expires_at_idx" ON "blog_comments" ("trashExpiresAt");--> statement-breakpoint
CREATE INDEX "blog_comments_trashed_by_idx" ON "blog_comments" ("trashedBy");--> statement-breakpoint
CREATE INDEX "blog_posts_trashed_at_idx" ON "blog_posts" ("trashedAt");--> statement-breakpoint
CREATE INDEX "blog_posts_trash_expires_at_idx" ON "blog_posts" ("trashExpiresAt");--> statement-breakpoint
CREATE INDEX "blog_posts_trashed_by_idx" ON "blog_posts" ("trashedBy");--> statement-breakpoint
CREATE INDEX "forum_comments_trashed_at_idx" ON "forum_comments" ("trashedAt");--> statement-breakpoint
CREATE INDEX "forum_comments_trash_expires_at_idx" ON "forum_comments" ("trashExpiresAt");--> statement-breakpoint
CREATE INDEX "forum_comments_trashed_by_idx" ON "forum_comments" ("trashedBy");--> statement-breakpoint
CREATE INDEX "forum_topics_trashed_at_idx" ON "forum_topics" ("trashedAt");--> statement-breakpoint
CREATE INDEX "forum_topics_trash_expires_at_idx" ON "forum_topics" ("trashExpiresAt");--> statement-breakpoint
CREATE INDEX "forum_topics_trashed_by_idx" ON "forum_topics" ("trashedBy");--> statement-breakpoint
ALTER TABLE "core_content_trash" ADD CONSTRAINT "core_content_trash_trashedBy_core_users_id_fkey" FOREIGN KEY ("trashedBy") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "blog_comments" ADD CONSTRAINT "blog_comments_trashedBy_core_users_id_fkey" FOREIGN KEY ("trashedBy") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "blog_posts" ADD CONSTRAINT "blog_posts_trashedBy_core_users_id_fkey" FOREIGN KEY ("trashedBy") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_comments" ADD CONSTRAINT "forum_comments_trashedBy_core_users_id_fkey" FOREIGN KEY ("trashedBy") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_topics" ADD CONSTRAINT "forum_topics_trashedBy_core_users_id_fkey" FOREIGN KEY ("trashedBy") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;