CREATE TABLE "core_users_known_devices" (
	"userId" integer,
	"deviceHash" varchar(64),
	"lastSignInAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_users_known_devices_pkey" PRIMARY KEY("userId","deviceHash")
);
--> statement-breakpoint
ALTER TABLE "core_users_known_devices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core_admin_sessions" ADD COLUMN "identityConfirmedAt" timestamp;--> statement-breakpoint
ALTER TABLE "core_users_mfa" ADD COLUMN "pendingTotpSecret" text;--> statement-breakpoint
ALTER TABLE "core_users_mfa" ADD COLUMN "failedAttempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "core_users_mfa" ADD COLUMN "lockedUntil" timestamp;--> statement-breakpoint
ALTER TABLE "core_roles" ADD COLUMN "requireMfa" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "core_sessions" ADD COLUMN "identityConfirmedAt" timestamp;--> statement-breakpoint
CREATE INDEX "core_users_known_devices_last_sign_in_at_idx" ON "core_users_known_devices" ("lastSignInAt");--> statement-breakpoint
ALTER TABLE "core_users_known_devices" ADD CONSTRAINT "core_users_known_devices_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;