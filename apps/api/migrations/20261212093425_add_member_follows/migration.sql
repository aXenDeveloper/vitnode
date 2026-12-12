CREATE TABLE "core_user_follows" (
	"followerId" integer,
	"followingId" integer,
	"inApp" boolean NOT NULL,
	"email" varchar(20) NOT NULL,
	"anonymous" boolean DEFAULT false NOT NULL,
	"followedAt" timestamp DEFAULT now() NOT NULL,
	"unfollowedAt" timestamp,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_user_follows_pkey" PRIMARY KEY("followerId","followingId")
);
--> statement-breakpoint
ALTER TABLE "core_user_follows" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core_roles" ADD COLUMN "maxFollowing" integer DEFAULT 5000;--> statement-breakpoint
ALTER TABLE "core_users" ADD COLUMN "allowFollowers" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "core_users" ADD COLUMN "showFollows" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "core_users" ADD COLUMN "followersCount" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "core_users" ADD COLUMN "followingCount" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "core_user_follows_following_active_idx" ON "core_user_follows" ("followingId","followerId") WHERE "unfollowedAt" IS NULL;--> statement-breakpoint
CREATE INDEX "core_user_follows_follower_active_idx" ON "core_user_follows" ("followerId","followedAt") WHERE "unfollowedAt" IS NULL;--> statement-breakpoint
ALTER TABLE "core_user_follows" ADD CONSTRAINT "core_user_follows_followerId_core_users_id_fkey" FOREIGN KEY ("followerId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_user_follows" ADD CONSTRAINT "core_user_follows_followingId_core_users_id_fkey" FOREIGN KEY ("followingId") REFERENCES "core_users"("id") ON DELETE CASCADE;