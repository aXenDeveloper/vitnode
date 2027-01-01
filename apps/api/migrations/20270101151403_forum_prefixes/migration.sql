CREATE TABLE "forum_prefix_aliases" (
	"slug" varchar(64) PRIMARY KEY,
	"prefixId" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "forum_prefix_aliases" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forum_prefixes" (
	"id" serial PRIMARY KEY,
	"name" jsonb NOT NULL,
	"slug" varchar(64) NOT NULL UNIQUE,
	"icon" varchar(64),
	"color" varchar(32),
	"roleIds" integer[],
	"status" varchar(16) DEFAULT 'active' NOT NULL,
	"mergedIntoId" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "forum_prefixes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- The column held free text that was never released; its labels are not ids.
ALTER TABLE "forum_topics" ALTER COLUMN "prefix" SET DATA TYPE integer USING NULL;--> statement-breakpoint
CREATE INDEX "forum_prefix_aliases_prefix_idx" ON "forum_prefix_aliases" ("prefixId");--> statement-breakpoint
CREATE INDEX "forum_prefixes_merged_into_idx" ON "forum_prefixes" ("mergedIntoId");--> statement-breakpoint
CREATE INDEX "forum_topics_prefix_published_at_idx" ON "forum_topics" ("prefix","publishedAt");--> statement-breakpoint
ALTER TABLE "forum_prefix_aliases" ADD CONSTRAINT "forum_prefix_aliases_prefixId_forum_prefixes_id_fkey" FOREIGN KEY ("prefixId") REFERENCES "forum_prefixes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_prefixes" ADD CONSTRAINT "forum_prefixes_mergedIntoId_forum_prefixes_id_fkey" FOREIGN KEY ("mergedIntoId") REFERENCES "forum_prefixes"("id") ON DELETE SET NULL;