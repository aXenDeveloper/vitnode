ALTER TABLE "forum_polls" ADD COLUMN "additionalQuestions" jsonb;
--> statement-breakpoint
ALTER TABLE "forum_polls" ADD COLUMN "presentation" jsonb;
--> statement-breakpoint
ALTER TABLE "forum_polls" ADD COLUMN "historicalResults" jsonb;
--> statement-breakpoint
ALTER TABLE "forum_poll_ballots" ADD COLUMN "publicConsent" boolean;
--> statement-breakpoint
ALTER TABLE "forum_poll_selections" ADD COLUMN "rankPoints" smallint;