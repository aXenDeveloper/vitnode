CREATE TABLE "core_moderation_spam_settings" (
	"id" integer PRIMARY KEY DEFAULT 1,
	"minApprovedPosts" integer DEFAULT 3 NOT NULL,
	"minAccountAgeHours" integer DEFAULT 24 NOT NULL,
	"checkSignUps" boolean DEFAULT true NOT NULL,
	"checkContent" boolean DEFAULT true NOT NULL,
	"onSpam" varchar(16) DEFAULT 'moderate' NOT NULL,
	"lastErrorAt" timestamp,
	"lastError" varchar(500),
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_moderation_spam_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_moderation_word_filters" (
	"id" serial PRIMARY KEY,
	"pattern" varchar(200) NOT NULL,
	"match" varchar(16) NOT NULL,
	"action" varchar(16) NOT NULL,
	"replacement" varchar(200),
	"applyToProfiles" boolean DEFAULT true NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"hits" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_moderation_word_filters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core_content_submissions" ADD COLUMN "filterReasons" jsonb;--> statement-breakpoint
ALTER TABLE "core_content_submissions" ADD COLUMN "spamCheck" jsonb;--> statement-breakpoint
ALTER TABLE "core_roles" ADD COLUMN "newMemberLinks" varchar(16) DEFAULT 'moderate' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "core_moderation_word_filters_pattern_idx" ON "core_moderation_word_filters" ("pattern","match");