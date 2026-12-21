CREATE TABLE "core_password_attempts" (
	"identifier" varchar(64) PRIMARY KEY,
	"attempts" integer NOT NULL,
	"retryAt" timestamp NOT NULL,
	"expiresAt" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_password_attempts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "core_password_attempts_expires_at_idx" ON "core_password_attempts" ("expiresAt");