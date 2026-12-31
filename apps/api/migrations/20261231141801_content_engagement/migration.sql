CREATE TABLE "blog_posts_placements" (
	"itemId" integer,
	"kind" varchar,
	"scope" integer DEFAULT 0,
	"expiresAt" timestamp,
	"placedAt" timestamp DEFAULT now() NOT NULL,
	"actorId" integer,
	CONSTRAINT "blog_posts_placements_pkey" PRIMARY KEY("itemId","kind","scope")
);
--> statement-breakpoint
ALTER TABLE "blog_posts_placements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "blog_posts_reading" (
	"userId" integer,
	"itemId" integer,
	"progress" integer DEFAULT 0 NOT NULL,
	"muted" boolean DEFAULT false NOT NULL,
	"readAt" timestamp,
	CONSTRAINT "blog_posts_reading_pkey" PRIMARY KEY("userId","itemId")
);
--> statement-breakpoint
ALTER TABLE "blog_posts_reading" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forum_topic_feedback" (
	"itemId" integer,
	"userId" integer,
	"kind" varchar,
	"value" integer NOT NULL,
	CONSTRAINT "forum_topic_feedback_pkey" PRIMARY KEY("itemId","kind","userId"),
	CONSTRAINT "forum_topic_feedback_range" CHECK (
        ("kind" = 'rating' AND "value" BETWEEN 1 AND 5)
        OR ("kind" = 'vote' AND "value" IN (-1, 1))
      )
);
--> statement-breakpoint
ALTER TABLE "forum_topic_feedback" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "blog_posts_placements_scope_kind_placedAt_index" ON "blog_posts_placements" ("scope","kind","placedAt");--> statement-breakpoint
CREATE INDEX "blog_posts_reading_itemId_index" ON "blog_posts_reading" ("itemId");--> statement-breakpoint
CREATE INDEX "forum_topic_feedback_userId_index" ON "forum_topic_feedback" ("userId");--> statement-breakpoint
ALTER TABLE "blog_posts_placements" ADD CONSTRAINT "blog_posts_placements_itemId_blog_posts_id_fkey" FOREIGN KEY ("itemId") REFERENCES "blog_posts"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "blog_posts_placements" ADD CONSTRAINT "blog_posts_placements_actorId_core_users_id_fkey" FOREIGN KEY ("actorId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "blog_posts_reading" ADD CONSTRAINT "blog_posts_reading_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "blog_posts_reading" ADD CONSTRAINT "blog_posts_reading_itemId_blog_posts_id_fkey" FOREIGN KEY ("itemId") REFERENCES "blog_posts"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_topic_feedback" ADD CONSTRAINT "forum_topic_feedback_itemId_forum_topics_id_fkey" FOREIGN KEY ("itemId") REFERENCES "forum_topics"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_topic_feedback" ADD CONSTRAINT "forum_topic_feedback_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;