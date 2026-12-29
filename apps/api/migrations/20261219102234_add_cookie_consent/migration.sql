CREATE TABLE "core_cookie_consent_records" (
	"id" bigserial PRIMARY KEY,
	"receiptId" uuid NOT NULL,
	"revision" integer NOT NULL,
	"action" varchar(16) NOT NULL,
	"source" varchar(16) NOT NULL,
	"purposes" jsonb NOT NULL,
	"policyVersion" varchar(32) NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_cookie_consent_records" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_cookie_consent_settings" (
	"id" integer PRIMARY KEY DEFAULT 1,
	"enabledIntegrations" jsonb DEFAULT '[]' NOT NULL,
	"copy" jsonb DEFAULT '{}' NOT NULL,
	"policyUrl" varchar(500),
	"lifetimeDays" integer DEFAULT 180 NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"updatedById" integer,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_cookie_consent_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE UNIQUE INDEX "core_cookie_consent_records_receipt_revision_key" ON "core_cookie_consent_records" ("receiptId","revision");--> statement-breakpoint
CREATE INDEX "core_cookie_consent_records_expires_idx" ON "core_cookie_consent_records" ("expiresAt");--> statement-breakpoint
ALTER TABLE "core_cookie_consent_settings" ADD CONSTRAINT "core_cookie_consent_settings_updatedById_core_users_id_fkey" FOREIGN KEY ("updatedById") REFERENCES "core_users"("id") ON DELETE SET NULL;