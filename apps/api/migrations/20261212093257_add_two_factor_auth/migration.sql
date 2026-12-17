CREATE TABLE "core_mfa_challenges" (
	"id" serial PRIMARY KEY,
	"tokenHash" varchar(64) NOT NULL UNIQUE,
	"userId" integer NOT NULL,
	"admin" boolean NOT NULL,
	"method" varchar(16) NOT NULL,
	"deviceBindingHash" varchar(64) NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"expiresAt" timestamp NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_mfa_challenges" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_users_mfa" (
	"userId" integer PRIMARY KEY,
	"totpSecret" text NOT NULL,
	"enabledAt" timestamp,
	"lastUsedStep" bigint,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_users_mfa" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_users_mfa_recovery_codes" (
	"id" serial PRIMARY KEY,
	"userId" integer NOT NULL,
	"codeHash" varchar(64) NOT NULL UNIQUE,
	"usedAt" timestamp
);
--> statement-breakpoint
ALTER TABLE "core_users_mfa_recovery_codes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "core_mfa_challenges_expires_at_idx" ON "core_mfa_challenges" ("expiresAt");--> statement-breakpoint
CREATE INDEX "core_users_mfa_recovery_codes_user_id_idx" ON "core_users_mfa_recovery_codes" ("userId");--> statement-breakpoint
ALTER TABLE "core_mfa_challenges" ADD CONSTRAINT "core_mfa_challenges_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_users_mfa" ADD CONSTRAINT "core_users_mfa_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_users_mfa_recovery_codes" ADD CONSTRAINT "core_users_mfa_recovery_codes_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;