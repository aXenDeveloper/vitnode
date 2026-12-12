CREATE TABLE "core_bulk_mail_failures" (
	"mailId" integer,
	"userId" integer,
	"error" varchar(255) NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_bulk_mail_failures_pkey" PRIMARY KEY("mailId","userId")
);
--> statement-breakpoint
ALTER TABLE "core_bulk_mail_failures" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_bulk_mails" (
	"id" serial PRIMARY KEY,
	"kind" varchar(16) NOT NULL,
	"subject" jsonb NOT NULL,
	"body" jsonb NOT NULL,
	"audience" jsonb NOT NULL,
	"noticeReason" text,
	"status" varchar(16) DEFAULT 'draft' NOT NULL,
	"scheduledAt" timestamp,
	"cursorUserId" integer DEFAULT 0 NOT NULL,
	"totalRecipients" integer,
	"sentCount" integer DEFAULT 0 NOT NULL,
	"failedCount" integer DEFAULT 0 NOT NULL,
	"createdById" integer,
	"startedAt" timestamp,
	"completedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_bulk_mails" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core_users" ADD COLUMN "newsletterConsentAt" timestamp;--> statement-breakpoint
CREATE INDEX "core_bulk_mails_status_scheduled_idx" ON "core_bulk_mails" ("status","scheduledAt");--> statement-breakpoint
CREATE INDEX "core_bulk_mails_created_at_id_idx" ON "core_bulk_mails" ("createdAt","id");--> statement-breakpoint
ALTER TABLE "core_bulk_mail_failures" ADD CONSTRAINT "core_bulk_mail_failures_mailId_core_bulk_mails_id_fkey" FOREIGN KEY ("mailId") REFERENCES "core_bulk_mails"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_bulk_mail_failures" ADD CONSTRAINT "core_bulk_mail_failures_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_bulk_mails" ADD CONSTRAINT "core_bulk_mails_createdById_core_users_id_fkey" FOREIGN KEY ("createdById") REFERENCES "core_users"("id") ON DELETE SET NULL;