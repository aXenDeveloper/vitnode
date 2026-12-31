ALTER TABLE "forum_polls" ADD COLUMN "additionalQuestions" jsonb;
--> statement-breakpoint
ALTER TABLE "forum_polls" ADD COLUMN "presentation" jsonb;
--> statement-breakpoint
ALTER TABLE "forum_polls" ADD COLUMN "historicalResults" jsonb;