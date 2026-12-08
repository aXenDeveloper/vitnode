CREATE TABLE "forum_topic_pins" (
	"topicId" integer PRIMARY KEY,
	"pinnedById" integer,
	"pinnedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "forum_topic_pins" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "forum_topic_pins" ADD CONSTRAINT "forum_topic_pins_topicId_forum_topics_id_fkey" FOREIGN KEY ("topicId") REFERENCES "forum_topics"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_topic_pins" ADD CONSTRAINT "forum_topic_pins_pinnedById_core_users_id_fkey" FOREIGN KEY ("pinnedById") REFERENCES "core_users"("id") ON DELETE SET NULL;