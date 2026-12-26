CREATE TABLE "achievement_progress" (
	"userId" integer,
	"ruleId" varchar(100),
	"evidence" jsonb DEFAULT '[]' NOT NULL,
	"earnedAt" timestamp,
	CONSTRAINT "achievement_progress_pkey" PRIMARY KEY("userId","ruleId")
);
--> statement-breakpoint
ALTER TABLE "achievement_progress" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "achievement_settings" (
	"ruleId" varchar(100) PRIMARY KEY,
	"enabled" boolean DEFAULT true NOT NULL,
	"icon" varchar(32),
	"xp" integer DEFAULT 100 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "achievement_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "achievement_progress" ADD CONSTRAINT "achievement_progress_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;