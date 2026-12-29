CREATE TABLE "downloads_activations" (
	"id" serial PRIMARY KEY,
	"grantId" integer NOT NULL,
	"label" varchar(120) NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"deactivatedAt" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "downloads_activations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "downloads_log" (
	"id" serial PRIMARY KEY,
	"grantId" integer NOT NULL,
	"releaseId" integer NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "downloads_log" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "downloads_editions" (
	"id" serial PRIMARY KEY,
	"resourceId" integer NOT NULL,
	"name" varchar(120) NOT NULL,
	"free" boolean NOT NULL
);
--> statement-breakpoint
ALTER TABLE "downloads_editions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "downloads_grants" (
	"id" serial PRIMARY KEY,
	"editionId" integer NOT NULL,
	"userId" integer NOT NULL,
	"source" text NOT NULL UNIQUE,
	"renewalKey" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"revokedAt" timestamp with time zone,
	"refundPending" boolean DEFAULT false NOT NULL,
	"useFrom" timestamp with time zone NOT NULL,
	"downloadFrom" timestamp with time zone NOT NULL,
	"useUntil" timestamp with time zone,
	"updatesUntil" timestamp with time zone,
	"downloadUntil" timestamp with time zone,
	"activationLimit" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "downloads_grants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "downloads_releases" (
	"id" serial PRIMARY KEY,
	"editionId" integer NOT NULL,
	"fileId" integer NOT NULL UNIQUE,
	"version" varchar(64) NOT NULL,
	"changelog" text NOT NULL,
	"publishedAt" timestamp with time zone DEFAULT now() NOT NULL,
	"withdrawnAt" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "downloads_releases" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "downloads_resources" (
	"id" serial PRIMARY KEY,
	"name" varchar(120) NOT NULL,
	"description" text NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"createdBy" integer,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "downloads_resources" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE UNIQUE INDEX "downloads_active_label_idx" ON "downloads_activations" ("grantId","label") WHERE "deactivatedAt" is null;--> statement-breakpoint
CREATE INDEX "downloads_grant_log_idx" ON "downloads_log" ("grantId","createdAt");--> statement-breakpoint
CREATE UNIQUE INDEX "downloads_edition_name_idx" ON "downloads_editions" ("resourceId","name");--> statement-breakpoint
CREATE INDEX "downloads_grant_lookup_idx" ON "downloads_grants" ("userId","editionId","renewalKey");--> statement-breakpoint
CREATE UNIQUE INDEX "downloads_edition_version_idx" ON "downloads_releases" ("editionId","version");--> statement-breakpoint
CREATE INDEX "downloads_published_idx" ON "downloads_resources" ("published","id");--> statement-breakpoint
ALTER TABLE "downloads_activations" ADD CONSTRAINT "downloads_activations_grantId_downloads_grants_id_fkey" FOREIGN KEY ("grantId") REFERENCES "downloads_grants"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "downloads_log" ADD CONSTRAINT "downloads_log_grantId_downloads_grants_id_fkey" FOREIGN KEY ("grantId") REFERENCES "downloads_grants"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "downloads_log" ADD CONSTRAINT "downloads_log_releaseId_downloads_releases_id_fkey" FOREIGN KEY ("releaseId") REFERENCES "downloads_releases"("id");--> statement-breakpoint
ALTER TABLE "downloads_editions" ADD CONSTRAINT "downloads_editions_resourceId_downloads_resources_id_fkey" FOREIGN KEY ("resourceId") REFERENCES "downloads_resources"("id");--> statement-breakpoint
ALTER TABLE "downloads_grants" ADD CONSTRAINT "downloads_grants_editionId_downloads_editions_id_fkey" FOREIGN KEY ("editionId") REFERENCES "downloads_editions"("id");--> statement-breakpoint
ALTER TABLE "downloads_grants" ADD CONSTRAINT "downloads_grants_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "downloads_releases" ADD CONSTRAINT "downloads_releases_editionId_downloads_editions_id_fkey" FOREIGN KEY ("editionId") REFERENCES "downloads_editions"("id");--> statement-breakpoint
ALTER TABLE "downloads_releases" ADD CONSTRAINT "downloads_releases_fileId_core_files_id_fkey" FOREIGN KEY ("fileId") REFERENCES "core_files"("id");--> statement-breakpoint
ALTER TABLE "downloads_resources" ADD CONSTRAINT "downloads_resources_createdBy_core_users_id_fkey" FOREIGN KEY ("createdBy") REFERENCES "core_users"("id") ON DELETE SET NULL;