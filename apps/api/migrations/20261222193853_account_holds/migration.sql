CREATE TABLE "core_user_account_holds" (
	"id" serial PRIMARY KEY,
	"userId" integer NOT NULL,
	"reason" varchar(32) NOT NULL,
	"note" varchar(1000),
	"source" varchar(16) NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"createdById" integer,
	"expiresAt" timestamp,
	"releasedAt" timestamp,
	"releasedById" integer,
	"releaseSource" varchar(16)
);
--> statement-breakpoint
ALTER TABLE "core_user_account_holds" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core_mfa_challenges" ADD COLUMN "authRevision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "core_users" ADD COLUMN "authRevision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "core_users_sso_operations" ADD COLUMN "authRevision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "core_user_account_holds_unreleased_idx" ON "core_user_account_holds" ("userId") WHERE "releasedAt" IS NULL;--> statement-breakpoint
CREATE INDEX "core_user_account_holds_user_id_idx" ON "core_user_account_holds" ("userId","createdAt");--> statement-breakpoint
ALTER TABLE "core_user_account_holds" ADD CONSTRAINT "core_user_account_holds_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_user_account_holds" ADD CONSTRAINT "core_user_account_holds_createdById_core_users_id_fkey" FOREIGN KEY ("createdById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_user_account_holds" ADD CONSTRAINT "core_user_account_holds_releasedById_core_users_id_fkey" FOREIGN KEY ("releasedById") REFERENCES "core_users"("id") ON DELETE SET NULL;