CREATE TABLE "core_users_mfa_imports" (
	"userId" integer PRIMARY KEY,
	"importedAt" timestamp DEFAULT now() NOT NULL,
	"rotatedAt" timestamp,
	"resetAt" timestamp
);
--> statement-breakpoint
ALTER TABLE "core_users_mfa_imports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core_mfa_challenges" ADD COLUMN "rotationSecret" text;--> statement-breakpoint
ALTER TABLE "core_users_mfa_imports" ADD CONSTRAINT "core_users_mfa_imports_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;