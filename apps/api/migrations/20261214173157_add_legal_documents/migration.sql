CREATE TABLE "core_legal_acceptances" (
	"userId" integer,
	"versionId" integer,
	"languageCode" varchar(20) NOT NULL,
	"source" varchar(16) NOT NULL,
	"acceptedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_legal_acceptances_pkey" PRIMARY KEY("userId","versionId")
);
--> statement-breakpoint
ALTER TABLE "core_legal_acceptances" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_legal_documents" (
	"kind" varchar(16) PRIMARY KEY,
	"lastVersion" integer DEFAULT 0 NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_legal_documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_legal_drafts" (
	"kind" varchar(16) PRIMARY KEY,
	"sourceVersion" integer,
	"revision" integer DEFAULT 0 NOT NULL,
	"translations" jsonb DEFAULT '[]' NOT NULL,
	"effectiveAt" timestamp with time zone,
	"termsAction" varchar(16) DEFAULT 'inform' NOT NULL,
	"announcedVersion" integer,
	"updatedById" integer,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_legal_drafts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_legal_email_campaigns" (
	"versionId" integer PRIMARY KEY,
	"status" varchar(16) DEFAULT 'fanning_out' NOT NULL,
	"boundaryUserId" integer NOT NULL,
	"cursorUserId" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"completedAt" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "core_legal_email_campaigns" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_legal_email_deliveries" (
	"id" bigserial PRIMARY KEY,
	"versionId" integer NOT NULL,
	"userId" integer NOT NULL,
	"status" varchar(16) DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"nextAttemptAt" timestamp with time zone DEFAULT now() NOT NULL,
	"skipReason" varchar(32),
	"providerMessageId" varchar(255),
	"lastError" varchar(500),
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_legal_email_deliveries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_legal_notice_dismissals" (
	"userId" integer,
	"versionId" integer,
	"dismissedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_legal_notice_dismissals_pkey" PRIMARY KEY("userId","versionId")
);
--> statement-breakpoint
ALTER TABLE "core_legal_notice_dismissals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_legal_versions" (
	"id" serial PRIMARY KEY,
	"kind" varchar(16) NOT NULL,
	"version" integer NOT NULL,
	"defaultLanguageCode" varchar(20) NOT NULL,
	"translations" jsonb NOT NULL,
	"action" varchar(16) NOT NULL,
	"announcedAt" timestamp with time zone DEFAULT now() NOT NULL,
	"effectiveAt" timestamp with time zone NOT NULL,
	"publishedById" integer,
	"requestKey" uuid NOT NULL,
	"draftRevision" integer NOT NULL,
	CONSTRAINT "core_legal_versions_effective_check" CHECK ("effectiveAt" >= "announcedAt")
);
--> statement-breakpoint
ALTER TABLE "core_legal_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "core_legal_acceptances_version_idx" ON "core_legal_acceptances" ("versionId");--> statement-breakpoint
CREATE UNIQUE INDEX "core_legal_email_deliveries_version_user_key" ON "core_legal_email_deliveries" ("versionId","userId");--> statement-breakpoint
CREATE INDEX "core_legal_email_deliveries_due_idx" ON "core_legal_email_deliveries" ("status","nextAttemptAt");--> statement-breakpoint
CREATE INDEX "core_legal_email_deliveries_user_idx" ON "core_legal_email_deliveries" ("userId");--> statement-breakpoint
CREATE UNIQUE INDEX "core_legal_versions_kind_version_key" ON "core_legal_versions" ("kind","version");--> statement-breakpoint
CREATE UNIQUE INDEX "core_legal_versions_request_key" ON "core_legal_versions" ("requestKey");--> statement-breakpoint
ALTER TABLE "core_legal_acceptances" ADD CONSTRAINT "core_legal_acceptances_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_legal_acceptances" ADD CONSTRAINT "core_legal_acceptances_versionId_core_legal_versions_id_fkey" FOREIGN KEY ("versionId") REFERENCES "core_legal_versions"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "core_legal_drafts" ADD CONSTRAINT "core_legal_drafts_kind_core_legal_documents_kind_fkey" FOREIGN KEY ("kind") REFERENCES "core_legal_documents"("kind") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_legal_drafts" ADD CONSTRAINT "core_legal_drafts_updatedById_core_users_id_fkey" FOREIGN KEY ("updatedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_legal_email_campaigns" ADD CONSTRAINT "core_legal_email_campaigns_1o4tKeU7ObJc_fkey" FOREIGN KEY ("versionId") REFERENCES "core_legal_versions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_legal_email_deliveries" ADD CONSTRAINT "core_legal_email_deliveries_E01WHT7lxIzR_fkey" FOREIGN KEY ("versionId") REFERENCES "core_legal_versions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_legal_email_deliveries" ADD CONSTRAINT "core_legal_email_deliveries_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_legal_notice_dismissals" ADD CONSTRAINT "core_legal_notice_dismissals_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_legal_notice_dismissals" ADD CONSTRAINT "core_legal_notice_dismissals_SLBwHX93n6Wl_fkey" FOREIGN KEY ("versionId") REFERENCES "core_legal_versions"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "core_legal_versions" ADD CONSTRAINT "core_legal_versions_kind_core_legal_documents_kind_fkey" FOREIGN KEY ("kind") REFERENCES "core_legal_documents"("kind") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "core_legal_versions" ADD CONSTRAINT "core_legal_versions_publishedById_core_users_id_fkey" FOREIGN KEY ("publishedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
INSERT INTO "core_legal_documents" ("kind") VALUES ('terms'), ('privacy') ON CONFLICT DO NOTHING;