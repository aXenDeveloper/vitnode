CREATE TABLE "forum_staff_replies" (
	"commentId" integer PRIMARY KEY,
	"topicId" integer NOT NULL,
	"authorId" integer NOT NULL,
	"version" integer NOT NULL,
	"markedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "forum_staff_replies" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "forum_staff_replies_topic_idx" ON "forum_staff_replies" ("topicId");--> statement-breakpoint
ALTER TABLE "forum_staff_replies" ADD CONSTRAINT "forum_staff_replies_commentId_forum_comments_id_fkey" FOREIGN KEY ("commentId") REFERENCES "forum_comments"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_staff_replies" ADD CONSTRAINT "forum_staff_replies_topicId_forum_topics_id_fkey" FOREIGN KEY ("topicId") REFERENCES "forum_topics"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_staff_replies" ADD CONSTRAINT "forum_staff_replies_authorId_core_users_id_fkey" FOREIGN KEY ("authorId") REFERENCES "core_users"("id") ON DELETE CASCADE;