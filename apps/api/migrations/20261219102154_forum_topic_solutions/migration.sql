CREATE TABLE "forum_topic_solutions" (
	"topicId" integer PRIMARY KEY,
	"commentId" integer,
	"selectedById" integer,
	"selectedAt" timestamp DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "forum_topic_solutions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "forum_topic_solutions_comment_id_idx" ON "forum_topic_solutions" ("commentId");--> statement-breakpoint
ALTER TABLE "forum_topic_solutions" ADD CONSTRAINT "forum_topic_solutions_topicId_forum_topics_id_fkey" FOREIGN KEY ("topicId") REFERENCES "forum_topics"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_topic_solutions" ADD CONSTRAINT "forum_topic_solutions_commentId_forum_comments_id_fkey" FOREIGN KEY ("commentId") REFERENCES "forum_comments"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "forum_topic_solutions" ADD CONSTRAINT "forum_topic_solutions_selectedById_core_users_id_fkey" FOREIGN KEY ("selectedById") REFERENCES "core_users"("id") ON DELETE SET NULL;