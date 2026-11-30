CREATE TABLE "core_content_follows" (
	"userId" integer,
	"contentTypeId" varchar(100),
	"itemId" varchar(64),
	"inApp" boolean NOT NULL,
	"email" varchar(20) NOT NULL,
	"followedAt" timestamp DEFAULT now() NOT NULL,
	"unfollowedAt" timestamp,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_content_follows_pkey" PRIMARY KEY("userId","contentTypeId","itemId")
);
--> statement-breakpoint
ALTER TABLE "core_content_follows" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core_notification_user_state" ADD COLUMN "followPreferences" jsonb;--> statement-breakpoint
CREATE INDEX "core_content_follows_active_idx" ON "core_content_follows" ("contentTypeId","itemId","userId") WHERE "unfollowedAt" IS NULL;--> statement-breakpoint
ALTER TABLE "core_content_follows" ADD CONSTRAINT "core_content_follows_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;