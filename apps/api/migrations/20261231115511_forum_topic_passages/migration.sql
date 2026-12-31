CREATE TABLE "forum_topic_passages" (
	"topicId" integer PRIMARY KEY,
	"authorId" integer NOT NULL,
	"rule" jsonb NOT NULL,
	"text" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "forum_topic_passages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "forum_topic_passages_author_idx" ON "forum_topic_passages" ("authorId");--> statement-breakpoint
ALTER TABLE "forum_topic_passages" ADD CONSTRAINT "forum_topic_passages_topicId_forum_topics_id_fkey" FOREIGN KEY ("topicId") REFERENCES "forum_topics"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_topic_passages" ADD CONSTRAINT "forum_topic_passages_authorId_core_users_id_fkey" FOREIGN KEY ("authorId") REFERENCES "core_users"("id") ON DELETE CASCADE;