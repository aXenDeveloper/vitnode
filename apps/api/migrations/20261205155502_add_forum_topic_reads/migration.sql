CREATE TABLE "forum_read_markers" (
	"userId" integer PRIMARY KEY,
	"allReadAt" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "forum_read_markers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forum_topic_reads" (
	"userId" integer,
	"topicId" integer,
	"commentCount" integer NOT NULL,
	"readAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "forum_topic_reads_pkey" PRIMARY KEY("userId","topicId")
);
--> statement-breakpoint
ALTER TABLE "forum_topic_reads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "forum_read_markers" ADD CONSTRAINT "forum_read_markers_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_topic_reads" ADD CONSTRAINT "forum_topic_reads_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_topic_reads" ADD CONSTRAINT "forum_topic_reads_topicId_forum_topics_id_fkey" FOREIGN KEY ("topicId") REFERENCES "forum_topics"("id") ON DELETE CASCADE;