CREATE SEQUENCE "public"."core_reactions_counts_version_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE TABLE "core_users_deletions" (
	"id" serial PRIMARY KEY,
	"userId" integer,
	"erasedUserId" integer NOT NULL,
	"source" varchar(16) NOT NULL,
	"requestedById" integer,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"scheduledAt" timestamp NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"lastError" text,
	"filesDeleted" integer DEFAULT 0 NOT NULL,
	"filesKept" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"cancelledAt" timestamp,
	"completedAt" timestamp
);
--> statement-breakpoint
ALTER TABLE "core_users_deletions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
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
CREATE TABLE "core_admin_permissions" (
	"id" serial PRIMARY KEY,
	"roleId" integer,
	"userId" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"protected" boolean DEFAULT false NOT NULL,
	"unrestricted" boolean DEFAULT false NOT NULL,
	"permissions" jsonb DEFAULT '[]' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_admin_permissions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_admin_sessions" (
	"id" serial PRIMARY KEY,
	"token" varchar(255) NOT NULL UNIQUE,
	"userId" integer NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"lastSeen" timestamp DEFAULT now() NOT NULL,
	"identityConfirmedAt" timestamp,
	"expiresAt" timestamp NOT NULL,
	"deviceId" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_admin_sessions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_ai_action_settings" (
	"actionKey" varchar(255) PRIMARY KEY,
	"enabled" boolean DEFAULT true NOT NULL,
	"modelId" varchar(100),
	"fallbackModelId" varchar(100),
	"maxInputCharacters" integer,
	"maxOutputTokens" integer,
	"timeoutMs" integer,
	"maxRetries" integer,
	"maxSteps" integer,
	"dailyLimit" integer,
	"instructions" text,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_ai_action_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_ai_budget_periods" (
	"id" serial PRIMARY KEY,
	"scopeKey" varchar(255) NOT NULL,
	"unit" varchar(10) NOT NULL,
	"periodStart" timestamp NOT NULL,
	"periodEnd" timestamp NOT NULL,
	"limitAmount" numeric(24,12),
	"spentAmount" numeric(24,12) DEFAULT '0' NOT NULL,
	"reservedAmount" numeric(24,12) DEFAULT '0' NOT NULL,
	"unknownCount" integer DEFAULT 0 NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_ai_budget_periods" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_ai_calls" (
	"id" serial PRIMARY KEY,
	"runId" integer NOT NULL,
	"attempt" integer DEFAULT 1 NOT NULL,
	"modelId" varchar(100) NOT NULL,
	"provider" varchar(100) NOT NULL,
	"providerModelId" varchar(255),
	"providerRequestId" varchar(255),
	"status" varchar(20) NOT NULL,
	"errorCode" varchar(64),
	"inputTokens" integer,
	"outputTokens" integer,
	"cacheReadTokens" integer,
	"cacheWriteTokens" integer,
	"reasoningTokens" integer,
	"images" integer DEFAULT 0 NOT NULL,
	"costUsd" numeric(24,12),
	"costSource" varchar(20) NOT NULL,
	"costReason" varchar(255),
	"pricingVersion" varchar(100),
	"pricingSnapshot" jsonb,
	"startedAt" timestamp NOT NULL,
	"finishedAt" timestamp,
	"reconciledAt" timestamp
);
--> statement-breakpoint
ALTER TABLE "core_ai_calls" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_ai_cost_adjustments" (
	"id" serial PRIMARY KEY,
	"callId" integer NOT NULL,
	"runId" integer NOT NULL,
	"previousCostUsd" numeric(24,12),
	"previousSource" varchar(20) NOT NULL,
	"newCostUsd" numeric(24,12) NOT NULL,
	"newSource" varchar(20) NOT NULL,
	"deltaUsd" numeric(24,12) NOT NULL,
	"reason" varchar(255) NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_ai_cost_adjustments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_ai_reservations" (
	"id" serial PRIMARY KEY,
	"runId" integer NOT NULL,
	"budgetPeriodId" integer NOT NULL,
	"amount" numeric(24,12) NOT NULL,
	"status" varchar(10) DEFAULT 'active' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"settledAt" timestamp
);
--> statement-breakpoint
ALTER TABLE "core_ai_reservations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_ai_role_permissions" (
	"roleId" integer,
	"permission" varchar(255),
	"granted" boolean DEFAULT true NOT NULL,
	"dailyLimit" integer,
	CONSTRAINT "core_ai_role_permissions_pkey" PRIMARY KEY("roleId","permission")
);
--> statement-breakpoint
ALTER TABLE "core_ai_role_permissions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_ai_role_policies" (
	"roleId" integer PRIMARY KEY,
	"monthlyPoints" numeric(24,12),
	"unlimited" boolean DEFAULT false NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_ai_role_policies" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_ai_runs" (
	"id" serial PRIMARY KEY,
	"actionKey" varchar(255) NOT NULL,
	"pluginId" varchar(100) NOT NULL,
	"actorType" varchar(10) NOT NULL,
	"userId" integer,
	"idempotencyKey" varchar(255),
	"resourceType" varchar(100),
	"resourceId" varchar(255),
	"status" varchar(20) NOT NULL,
	"errorCode" varchar(64),
	"promptVersion" integer NOT NULL,
	"pointsConversionVersion" integer NOT NULL,
	"modelId" varchar(100),
	"provider" varchar(100),
	"providerModelId" varchar(255),
	"inputTokens" integer,
	"outputTokens" integer,
	"cacheReadTokens" integer,
	"cacheWriteTokens" integer,
	"reasoningTokens" integer,
	"costUsd" numeric(24,12),
	"costSource" varchar(20),
	"chargedUsd" numeric(24,12),
	"chargedPoints" numeric(24,12),
	"reservedUsd" numeric(24,12) DEFAULT '0' NOT NULL,
	"reservedPoints" numeric(24,12) DEFAULT '0' NOT NULL,
	"settlement" varchar(20) DEFAULT 'pending' NOT NULL,
	"leaseExpiresAt" timestamp,
	"accepted" boolean,
	"acceptedAt" timestamp,
	"sourceFingerprint" varchar(64),
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"startedAt" timestamp,
	"finishedAt" timestamp,
	"settledAt" timestamp
);
--> statement-breakpoint
ALTER TABLE "core_ai_runs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_ai_settings" (
	"id" integer PRIMARY KEY DEFAULT 1,
	"enabled" boolean DEFAULT true NOT NULL,
	"monthlyBudgetUsd" numeric(24,12),
	"systemMonthlyBudgetUsd" numeric(24,12),
	"defaultMonthlyPoints" numeric(24,12) DEFAULT '0' NOT NULL,
	"pointsConversionVersion" integer DEFAULT 1 NOT NULL,
	"userRequestsPerMinute" integer DEFAULT 10 NOT NULL,
	"userConcurrency" integer DEFAULT 2 NOT NULL,
	"systemConcurrency" integer DEFAULT 2 NOT NULL,
	"systemRequestsPerMinute" integer DEFAULT 15 NOT NULL,
	"historyRetentionDays" integer DEFAULT 365 NOT NULL,
	"altEnabled" boolean DEFAULT false NOT NULL,
	"altBatchSize" integer DEFAULT 10 NOT NULL,
	"altScanCursor" integer DEFAULT 0 NOT NULL,
	"altScanStartedAt" timestamp,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_ai_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_ai_translation_sources" (
	"id" serial PRIMARY KEY,
	"contentTypeId" varchar(255) NOT NULL,
	"itemId" varchar(64) NOT NULL,
	"locale" varchar(32) NOT NULL,
	"field" varchar(255) NOT NULL,
	"sourceLocale" varchar(32) NOT NULL,
	"sourceFingerprint" varchar(64) NOT NULL,
	"targetFingerprint" varchar(64) NOT NULL,
	"origin" varchar(10) NOT NULL,
	"updatedById" integer,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_ai_translation_sources" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_ai_user_overrides" (
	"userId" integer PRIMARY KEY,
	"monthlyPoints" numeric(24,12),
	"unlimited" boolean DEFAULT false NOT NULL,
	"blocked" boolean DEFAULT false NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_ai_user_overrides" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_audit_logs" (
	"id" bigserial PRIMARY KEY,
	"pluginId" varchar(255) NOT NULL,
	"area" varchar(16) NOT NULL,
	"action" varchar(150) NOT NULL,
	"actorType" varchar(16) NOT NULL,
	"actorId" integer,
	"actorName" varchar(255),
	"targetType" varchar(100) NOT NULL,
	"targetId" varchar(64),
	"targetLabel" varchar(255),
	"changes" jsonb,
	"metadata" jsonb DEFAULT '{}' NOT NULL,
	"contentTypeId" varchar(100),
	"revisionId" integer,
	"scopeFamily" varchar(100),
	"scopeId" varchar(64),
	"ipAddress" varchar(45),
	"correlationId" varchar(64),
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_audit_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_content_access_rule_roles" (
	"ruleId" integer,
	"roleId" integer,
	CONSTRAINT "core_content_access_rule_roles_pkey" PRIMARY KEY("ruleId","roleId")
);
--> statement-breakpoint
ALTER TABLE "core_content_access_rule_roles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_content_access_rules" (
	"id" serial PRIMARY KEY,
	"family" varchar(100) NOT NULL,
	"scopeId" varchar(64) NOT NULL,
	"action" varchar(32) NOT NULL,
	"mode" varchar(16) NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_content_access_rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_content_activity" (
	"id" bigserial PRIMARY KEY,
	"contentTypeId" varchar(100) NOT NULL,
	"itemId" varchar(64) NOT NULL,
	"pluginId" varchar(255) NOT NULL,
	"action" varchar(64) NOT NULL,
	"actorId" integer,
	"data" jsonb DEFAULT '{}' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_content_activity" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_content_containers" (
	"id" serial PRIMARY KEY,
	"pluginId" varchar(255) NOT NULL,
	"definitionId" varchar(100) NOT NULL,
	"parentId" integer,
	"name" varchar(255) NOT NULL,
	"slug" varchar(160) NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"metadata" jsonb DEFAULT '{}' NOT NULL,
	"translations" jsonb DEFAULT '{}' NOT NULL,
	"policies" jsonb DEFAULT '{}' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_content_containers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_content_documents" (
	"id" serial PRIMARY KEY,
	"contentTypeId" varchar(100) NOT NULL,
	"itemId" varchar(64) NOT NULL,
	"field" varchar(100) NOT NULL,
	"language" varchar(35) DEFAULT '' NOT NULL,
	"state" bytea NOT NULL,
	"fileIds" integer[],
	"baseVersion" integer,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"updatedBy" integer
);
--> statement-breakpoint
ALTER TABLE "core_content_documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_content_drafts" (
	"id" serial PRIMARY KEY,
	"contentTypeId" varchar(100) NOT NULL,
	"itemId" varchar(64) NOT NULL,
	"language" varchar(32) DEFAULT '' NOT NULL,
	"values" jsonb DEFAULT '{}' NOT NULL,
	"baseVersion" integer DEFAULT 0 NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"updatedBy" integer
);
--> statement-breakpoint
ALTER TABLE "core_content_drafts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_content_field_locks" (
	"id" serial PRIMARY KEY,
	"contentTypeId" varchar(100) NOT NULL,
	"itemId" varchar(64) NOT NULL,
	"field" varchar(100) NOT NULL,
	"language" varchar(32) DEFAULT '' NOT NULL,
	"userId" integer NOT NULL,
	"acquiredAt" timestamp DEFAULT now() NOT NULL,
	"expiresAt" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_content_field_locks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_moderation_word_filters" (
	"id" serial PRIMARY KEY,
	"pattern" varchar(200) NOT NULL,
	"match" varchar(16) NOT NULL,
	"action" varchar(16) NOT NULL,
	"replacement" varchar(200),
	"applyToProfiles" boolean DEFAULT true NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"hits" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_moderation_word_filters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_content_follows" (
	"userId" integer,
	"contentTypeId" varchar(100),
	"itemId" varchar(64),
	"inApp" boolean NOT NULL,
	"email" varchar(20) NOT NULL,
	"anonymous" boolean DEFAULT false NOT NULL,
	"followedAt" timestamp DEFAULT now() NOT NULL,
	"deliverFrom" timestamp,
	"unfollowedAt" timestamp,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_content_follows_pkey" PRIMARY KEY("userId","contentTypeId","itemId")
);
--> statement-breakpoint
ALTER TABLE "core_content_follows" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_content_submissions" (
	"id" serial PRIMARY KEY,
	"pluginId" varchar(255) NOT NULL,
	"contentTypeId" varchar(100) NOT NULL,
	"itemId" varchar(64) NOT NULL,
	"containerDefinitionId" varchar(100),
	"containerId" integer,
	"kind" varchar(16) NOT NULL,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"values" jsonb DEFAULT '{}' NOT NULL,
	"baseValues" jsonb,
	"baseVersion" integer,
	"baseUpdatedAt" timestamp,
	"authorId" integer,
	"reviewerId" integer,
	"reason" text,
	"revisionId" integer,
	"filterReasons" jsonb,
	"requirement" varchar(32),
	"decidedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_content_submissions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_content_ai_translation_jobs" (
	"id" serial PRIMARY KEY,
	"targetKind" varchar(20) DEFAULT 'content' NOT NULL,
	"contentTypeId" varchar(150) NOT NULL,
	"recordId" varchar(64) NOT NULL,
	"field" varchar(100) NOT NULL,
	"sourceFingerprint" varchar(64) NOT NULL,
	"targetLocale" varchar(32) NOT NULL,
	"mode" varchar(10) DEFAULT 'automatic' NOT NULL,
	"sourceLocaleHint" varchar(32),
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"reason" varchar(40),
	"attempts" integer DEFAULT 0 NOT NULL,
	"maxAttempts" integer DEFAULT 3 NOT NULL,
	"availableAt" timestamp DEFAULT now() NOT NULL,
	"leaseOwner" varchar(36),
	"leaseExpiresAt" timestamp,
	"requestedBy" integer,
	"requestedAt" timestamp DEFAULT now() NOT NULL,
	"completedAt" timestamp,
	"runId" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_content_ai_translation_jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_content_ai_translations" (
	"id" serial PRIMARY KEY,
	"targetKind" varchar(20) DEFAULT 'content' NOT NULL,
	"contentTypeId" varchar(150) NOT NULL,
	"recordId" varchar(64) NOT NULL,
	"field" varchar(100) NOT NULL,
	"sourceFingerprint" varchar(64) NOT NULL,
	"targetLocale" varchar(32) NOT NULL,
	"sourceLocale" varchar(32),
	"value" jsonb NOT NULL,
	"runId" integer,
	"modelId" varchar(100),
	"promptVersion" integer NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"supersededAt" timestamp
);
--> statement-breakpoint
ALTER TABLE "core_content_ai_translations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_content_language_detections" (
	"textFingerprint" varchar(64) PRIMARY KEY,
	"locale" varchar(32),
	"confident" boolean NOT NULL,
	"detectorVersion" integer NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_content_language_detections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_content_translation_settings" (
	"id" integer PRIMARY KEY DEFAULT 1,
	"enabled" boolean DEFAULT true NOT NULL,
	"locales" jsonb DEFAULT '["en","pl"]' NOT NULL,
	"monthlyBudgetUsd" numeric(24,12) DEFAULT '5',
	"userHourlyLimit" integer DEFAULT 100 NOT NULL,
	"retentionDays" integer DEFAULT 30 NOT NULL,
	"cleanupCursor" integer DEFAULT 0 NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_content_translation_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_content_views" (
	"contentTypeId" varchar(100),
	"itemId" varchar(64),
	"count" bigint DEFAULT 0 NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_content_views_pkey" PRIMARY KEY("contentTypeId","itemId")
);
--> statement-breakpoint
ALTER TABLE "core_content_views" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_content_file_refs" (
	"id" serial PRIMARY KEY,
	"revisionId" integer NOT NULL,
	"fileId" integer NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_content_file_refs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_content_revisions" (
	"id" serial PRIMARY KEY,
	"pluginId" varchar(255) NOT NULL,
	"contentTypeId" varchar(100) NOT NULL,
	"itemId" varchar(64) NOT NULL,
	"languageId" integer,
	"version" integer NOT NULL,
	"operation" varchar(20) NOT NULL,
	"snapshot" jsonb DEFAULT '{}' NOT NULL,
	"changedFields" jsonb DEFAULT '[]' NOT NULL,
	"actorType" varchar(16) DEFAULT 'system' NOT NULL,
	"actorUserId" integer,
	"restoredFromRevisionId" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_content_revisions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_content_schedules" (
	"id" serial PRIMARY KEY,
	"pluginId" varchar(255) NOT NULL,
	"contentTypeId" varchar(100) NOT NULL,
	"itemId" varchar(64) NOT NULL,
	"action" varchar(16) NOT NULL,
	"scheduledFor" timestamp NOT NULL,
	"generation" integer DEFAULT 1 NOT NULL,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"createdBy" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"completedAt" timestamp,
	"lastError" text,
	"effectsError" text
);
--> statement-breakpoint
ALTER TABLE "core_content_schedules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_content_slug_history" (
	"id" serial PRIMARY KEY,
	"pluginId" varchar(255) NOT NULL,
	"contentTypeId" varchar(100) NOT NULL,
	"itemId" varchar(64) NOT NULL,
	"languageId" integer,
	"slug" varchar(160) NOT NULL,
	"path" varchar(512) NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"retiredAt" timestamp
);
--> statement-breakpoint
ALTER TABLE "core_content_slug_history" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_cron" (
	"id" serial PRIMARY KEY,
	"name" varchar(255) NOT NULL,
	"description" varchar(255),
	"lastRun" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"pluginId" varchar(100) NOT NULL,
	"module" varchar(100) NOT NULL,
	"nextRun" timestamp,
	"schedule" varchar(100) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_cron" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_admin_dashboard" (
	"id" serial PRIMARY KEY,
	"userId" integer NOT NULL UNIQUE,
	"widgets" jsonb DEFAULT '[]' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_admin_dashboard" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_files" (
	"id" serial PRIMARY KEY,
	"name" varchar(255) NOT NULL,
	"key" varchar(512) NOT NULL UNIQUE,
	"folder" varchar(255) NOT NULL,
	"mimeType" varchar(255),
	"size" integer DEFAULT 0 NOT NULL,
	"userId" integer,
	"pluginId" varchar(100),
	"metadata" jsonb DEFAULT '{}' NOT NULL,
	"fingerprint" varchar(64),
	"altPolicy" varchar(16) DEFAULT 'automatic' NOT NULL,
	"visibility" varchar(16) DEFAULT 'public' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_files_alt" (
	"id" serial PRIMARY KEY,
	"fileId" integer NOT NULL,
	"languageCode" varchar(32) NOT NULL,
	"text" text NOT NULL,
	"origin" varchar(10) NOT NULL,
	"fileFingerprint" varchar(64),
	"runId" integer,
	"updatedById" integer,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_files_alt" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_files_alt_analysis" (
	"id" serial PRIMARY KEY,
	"fileId" integer NOT NULL,
	"fileFingerprint" varchar(64) NOT NULL,
	"description" text NOT NULL,
	"runId" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_files_alt_analysis" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_files_alt_state" (
	"fileId" integer PRIMARY KEY,
	"status" varchar(20) NOT NULL,
	"lastError" varchar(255),
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_files_alt_state" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_oauth_attempts" (
	"provider" varchar(255) NOT NULL,
	"stateHash" varchar(64) PRIMARY KEY,
	"sessionHash" varchar(64) NOT NULL,
	"ownerId" integer NOT NULL,
	"codeVerifier" text NOT NULL,
	"expiresAt" timestamp NOT NULL,
	"claimed" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_oauth_attempts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_users_oauth_grants" (
	"ownerId" integer,
	"provider" varchar(255),
	"accountId" varchar(255) NOT NULL,
	"scopes" text[] NOT NULL,
	"expiresAt" timestamp,
	"sealedTokens" text NOT NULL,
	"hasRefresh" boolean DEFAULT false NOT NULL,
	CONSTRAINT "core_users_oauth_grants_pkey" PRIMARY KEY("ownerId","provider")
);
--> statement-breakpoint
ALTER TABLE "core_users_oauth_grants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_users_oauth_permissions" (
	"plugin" varchar(255),
	"provider" varchar(255),
	"permission" varchar(255),
	"fingerprint" varchar(64) NOT NULL,
	"ownerId" integer,
	CONSTRAINT "core_users_oauth_permissions_pkey" PRIMARY KEY("ownerId","provider","plugin","permission")
);
--> statement-breakpoint
ALTER TABLE "core_users_oauth_permissions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_languages" (
	"id" serial PRIMARY KEY,
	"code" varchar(32) NOT NULL UNIQUE,
	"name" varchar(255) NOT NULL,
	"timezone" varchar(255) DEFAULT 'UTC' NOT NULL,
	"protected" boolean DEFAULT false NOT NULL,
	"default" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"time24" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_languages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_languages_words" (
	"id" serial PRIMARY KEY,
	"languageCode" varchar NOT NULL,
	"pluginCode" varchar(50) NOT NULL,
	"itemId" integer NOT NULL,
	"value" text NOT NULL,
	"tableName" varchar(255) NOT NULL,
	"variable" varchar(255) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_languages_words" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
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
CREATE TABLE "core_logs" (
	"id" serial PRIMARY KEY,
	"pluginId" varchar(255) NOT NULL,
	"type" varchar(10) NOT NULL,
	"content" text NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"ipAddress" varchar(45) NOT NULL,
	"method" varchar(10) DEFAULT 'GET' NOT NULL,
	"path" text DEFAULT 'localhost' NOT NULL,
	"userAgent" text,
	"statusCode" integer DEFAULT 500 NOT NULL,
	"userId" integer
);
--> statement-breakpoint
ALTER TABLE "core_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_mentions" (
	"id" serial PRIMARY KEY,
	"pluginId" varchar(100) NOT NULL,
	"targetType" varchar(100) NOT NULL,
	"targetId" varchar(100) NOT NULL,
	"userId" integer NOT NULL,
	"actorId" integer,
	"eventId" bigint,
	"notified" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_mentions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_mfa_challenges" (
	"id" serial PRIMARY KEY,
	"tokenHash" varchar(64) NOT NULL UNIQUE,
	"userId" integer NOT NULL,
	"admin" boolean NOT NULL,
	"method" varchar(16) NOT NULL,
	"deviceBindingHash" varchar(64) NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"rotationSecret" text,
	"authRevision" integer DEFAULT 0 NOT NULL,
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
	"pendingTotpSecret" text,
	"failedAttempts" integer DEFAULT 0 NOT NULL,
	"lockedUntil" timestamp,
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
CREATE TABLE "core_moderation_report_events" (
	"id" serial PRIMARY KEY,
	"reportId" integer NOT NULL,
	"type" varchar(32) NOT NULL,
	"actorId" integer,
	"data" jsonb DEFAULT '{}' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_moderation_report_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_moderation_report_reasons" (
	"id" serial PRIMARY KEY,
	"code" varchar(32) NOT NULL UNIQUE,
	"requiresDetails" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_moderation_report_reasons" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_moderation_reports" (
	"id" serial PRIMARY KEY,
	"pluginId" varchar(100) NOT NULL,
	"targetType" varchar(100) NOT NULL,
	"targetId" varchar(64) NOT NULL,
	"reporterId" integer,
	"reason" varchar(32) NOT NULL,
	"description" text,
	"snapshot" jsonb NOT NULL,
	"targetTitle" varchar(500),
	"status" varchar(20) DEFAULT 'new' NOT NULL,
	"assigneeId" integer,
	"resolution" varchar(32),
	"resolutionNote" text,
	"resolvedAt" timestamp,
	"resolvedById" integer,
	"scopeFamily" varchar(100),
	"scopeId" varchar(64),
	"openKey" varchar(255) UNIQUE,
	"boardRank" numeric,
	"version" integer DEFAULT 1 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_moderation_reports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_moderators_permissions" (
	"id" serial PRIMARY KEY,
	"roleId" integer,
	"userId" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"protected" boolean DEFAULT false NOT NULL,
	"unrestricted" boolean DEFAULT false NOT NULL,
	"permissions" jsonb DEFAULT '[]' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_moderators_permissions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_notification_deliveries" (
	"id" bigserial PRIMARY KEY,
	"userId" integer NOT NULL,
	"channel" varchar(20) NOT NULL,
	"mode" varchar(20) NOT NULL,
	"eventId" bigint,
	"idempotencyKey" varchar(255) NOT NULL UNIQUE,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"maxAttempts" integer DEFAULT 5 NOT NULL,
	"availableAt" timestamp DEFAULT now() NOT NULL,
	"periodStart" timestamp,
	"periodEnd" timestamp,
	"itemCount" integer DEFAULT 0 NOT NULL,
	"providerMessageId" varchar(255),
	"lastError" varchar(500),
	"skipReason" varchar(50),
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"sentAt" timestamp
);
--> statement-breakpoint
ALTER TABLE "core_notification_deliveries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_notification_events" (
	"id" bigserial PRIMARY KEY,
	"pluginId" varchar(100) NOT NULL,
	"type" varchar(100) NOT NULL,
	"schemaVersion" integer DEFAULT 1 NOT NULL,
	"idempotencyKey" varchar(255) NOT NULL,
	"actorId" integer,
	"subjectType" varchar(100),
	"subjectId" varchar(100),
	"groupKey" varchar(255),
	"data" jsonb DEFAULT '{}' NOT NULL,
	"recipientIds" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"allowSelf" boolean DEFAULT false NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"recipientCursor" integer DEFAULT 0 NOT NULL,
	"deliveredCount" integer DEFAULT 0 NOT NULL,
	"lastError" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"completedAt" timestamp
);
--> statement-breakpoint
ALTER TABLE "core_notification_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_notification_receipts" (
	"eventId" bigint,
	"userId" integer,
	"notificationId" bigint,
	"seq" integer,
	"emailPending" boolean DEFAULT false NOT NULL,
	"emailDeliveryId" bigint,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_notification_receipts_pkey" PRIMARY KEY("eventId","userId")
);
--> statement-breakpoint
ALTER TABLE "core_notification_receipts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_notification_settings" (
	"key" varchar(255) PRIMARY KEY,
	"value" jsonb DEFAULT '{}' NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_notification_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_notification_user_state" (
	"userId" integer PRIMARY KEY,
	"unreadCount" integer DEFAULT 0 NOT NULL,
	"revision" bigint DEFAULT 0 NOT NULL,
	"preferences" jsonb DEFAULT '{}' NOT NULL,
	"followPreferences" jsonb,
	"pushPreviews" boolean DEFAULT true NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_notification_user_state" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_notifications" (
	"id" bigserial PRIMARY KEY,
	"userId" integer NOT NULL,
	"pluginId" varchar(100) NOT NULL,
	"type" varchar(100) NOT NULL,
	"category" varchar(50) NOT NULL,
	"groupKey" varchar(255) NOT NULL,
	"groupBucket" bigint DEFAULT 0 NOT NULL,
	"subjectType" varchar(100),
	"subjectId" varchar(100),
	"latestEventId" bigint NOT NULL,
	"eventCount" integer DEFAULT 1 NOT NULL,
	"activitySeq" integer DEFAULT 1 NOT NULL,
	"readSeq" integer DEFAULT 0 NOT NULL,
	"readAt" timestamp,
	"archivedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"lastActivityAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_notifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_page_layouts" (
	"pageId" varchar(120) PRIMARY KEY,
	"zones" jsonb DEFAULT '{}' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_page_layouts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_users_passkey_challenges" (
	"id" serial PRIMARY KEY,
	"tokenHash" varchar(64) NOT NULL UNIQUE,
	"ceremony" varchar(16) NOT NULL,
	"challenge" varchar(128) NOT NULL,
	"userId" integer,
	"webauthnUserId" varchar(128),
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"expiresAt" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_users_passkey_challenges" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_users_passkeys" (
	"id" serial PRIMARY KEY,
	"userId" integer NOT NULL,
	"credentialId" varchar(1024) NOT NULL UNIQUE,
	"publicKey" text NOT NULL,
	"counter" bigint DEFAULT 0 NOT NULL,
	"webauthnUserId" varchar(128) NOT NULL,
	"transports" varchar(32)[] DEFAULT '{}'::varchar(32)[] NOT NULL,
	"deviceType" varchar(32) NOT NULL,
	"backedUp" boolean DEFAULT false NOT NULL,
	"aaguid" varchar(36),
	"name" varchar(64) NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"lastUsedAt" timestamp
);
--> statement-breakpoint
ALTER TABLE "core_users_passkeys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_payments" (
	"id" uuid PRIMARY KEY,
	"pluginId" varchar(100) NOT NULL,
	"reference" varchar(255) NOT NULL,
	"userId" integer,
	"providerId" varchar(100) NOT NULL,
	"providerType" varchar(50) NOT NULL,
	"amount" bigint NOT NULL,
	"currency" varchar(3) NOT NULL,
	"description" varchar(255) NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"providerStatus" varchar(50),
	"checkoutId" varchar(255),
	"checkoutUrl" text,
	"livemode" boolean,
	"errorCode" varchar(64),
	"expiresAt" timestamp NOT NULL,
	"syncedAt" timestamp,
	"completedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_payments_amount_positive" CHECK ("amount" > 0)
);
--> statement-breakpoint
ALTER TABLE "core_payments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_payments_webhook_events" (
	"providerId" varchar(100),
	"eventId" varchar(255),
	"type" varchar(100) NOT NULL,
	"paymentId" uuid,
	"receivedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_payments_webhook_events_pkey" PRIMARY KEY("providerId","eventId")
);
--> statement-breakpoint
ALTER TABLE "core_payments_webhook_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_profile_field_categories" (
	"id" serial PRIMARY KEY,
	"label" jsonb NOT NULL,
	"position" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_profile_field_categories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_profile_field_values" (
	"userId" integer,
	"fieldId" integer,
	"value" jsonb NOT NULL,
	"audience" varchar(16) NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_profile_field_values_pkey" PRIMARY KEY("userId","fieldId")
);
--> statement-breakpoint
ALTER TABLE "core_profile_field_values" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_profile_fields" (
	"id" serial PRIMARY KEY,
	"categoryId" integer NOT NULL,
	"key" varchar(64) NOT NULL UNIQUE,
	"type" varchar(16) NOT NULL,
	"status" varchar(16) DEFAULT 'active' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"label" jsonb NOT NULL,
	"description" jsonb DEFAULT '[]' NOT NULL,
	"audience" varchar(16) DEFAULT 'owner' NOT NULL,
	"editableBy" varchar(16) DEFAULT 'member' NOT NULL,
	"required" boolean DEFAULT false NOT NULL,
	"roleIds" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"settings" jsonb DEFAULT '{}' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_profile_fields" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_push_subscriptions" (
	"id" serial PRIMARY KEY,
	"userId" integer NOT NULL,
	"deviceId" integer NOT NULL,
	"endpoint" varchar(2048) NOT NULL UNIQUE,
	"p256dh" varchar(255) NOT NULL,
	"auth" varchar(255) NOT NULL,
	"consecutiveFailures" integer DEFAULT 0 NOT NULL,
	"lastSuccessAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_push_subscriptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_queue" (
	"id" serial PRIMARY KEY,
	"pluginId" varchar(100) NOT NULL,
	"name" varchar(100) NOT NULL,
	"queue" varchar(100) DEFAULT 'default' NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"payload" jsonb DEFAULT '{}' NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"maxAttempts" integer DEFAULT 3 NOT NULL,
	"availableAt" timestamp DEFAULT now() NOT NULL,
	"reservedAt" timestamp,
	"lastError" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"completedAt" timestamp,
	"dedupeKey" varchar(255)
);
--> statement-breakpoint
ALTER TABLE "core_queue" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_reactions" (
	"id" serial PRIMARY KEY,
	"code" varchar(32) NOT NULL UNIQUE,
	"kind" varchar(10) NOT NULL,
	"icon" varchar(100),
	"fileId" integer,
	"posterFileId" integer,
	"points" integer DEFAULT 0 NOT NULL,
	"allRoles" boolean DEFAULT true NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_reactions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_reactions_counts" (
	"pluginId" varchar(100),
	"targetType" varchar(100),
	"targetId" varchar(64),
	"reactionId" integer,
	"count" integer DEFAULT 0 NOT NULL,
	"version" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "core_reactions_counts_pkey" PRIMARY KEY("pluginId","targetType","targetId","reactionId")
);
--> statement-breakpoint
ALTER TABLE "core_reactions_counts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_reactions_entries" (
	"id" serial PRIMARY KEY,
	"pluginId" varchar(100) NOT NULL,
	"targetType" varchar(100) NOT NULL,
	"targetId" varchar(64) NOT NULL,
	"reactionId" integer NOT NULL,
	"userId" integer NOT NULL,
	"targetAuthorId" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_reactions_entries_unique" UNIQUE("pluginId","targetType","targetId","userId","reactionId")
);
--> statement-breakpoint
ALTER TABLE "core_reactions_entries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_reactions_roles" (
	"reactionId" integer,
	"roleId" integer,
	"dailyLimit" integer,
	CONSTRAINT "core_reactions_roles_pkey" PRIMARY KEY("reactionId","roleId")
);
--> statement-breakpoint
ALTER TABLE "core_reactions_roles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_role_promotion_applications" (
	"ruleId" integer,
	"userId" integer,
	"previousRoleId" integer,
	"grantId" integer,
	"appliedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_role_promotion_applications_pkey" PRIMARY KEY("ruleId","userId")
);
--> statement-breakpoint
ALTER TABLE "core_role_promotion_applications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_role_promotion_rules" (
	"id" serial PRIMARY KEY,
	"name" varchar(255) NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"mode" varchar(16) DEFAULT 'once' NOT NULL,
	"conditions" jsonb NOT NULL,
	"fromRoleIds" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"excludeRoleIds" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"action" varchar(32) NOT NULL,
	"roleId" integer NOT NULL,
	"durationDays" integer,
	"stopProcessing" boolean DEFAULT false NOT NULL,
	"lastRunAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_role_promotion_rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_role_settings" (
	"roleId" integer,
	"pluginId" varchar(255),
	"key" varchar(100),
	"value" jsonb,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_role_settings_pkey" PRIMARY KEY("roleId","pluginId","key")
);
--> statement-breakpoint
ALTER TABLE "core_role_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_roles" (
	"id" serial PRIMARY KEY,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp NOT NULL,
	"protected" boolean DEFAULT false NOT NULL,
	"default" boolean DEFAULT false NOT NULL,
	"root" boolean DEFAULT false NOT NULL,
	"guest" boolean DEFAULT false NOT NULL,
	"color" varchar(50),
	"prefix" varchar(64),
	"allowUploadFiles" boolean DEFAULT true NOT NULL,
	"totalMaxStorage" integer,
	"maxStorageForSubmit" integer,
	"editorUploadKinds" varchar(16)[] DEFAULT '{image}'::varchar(16)[] NOT NULL,
	"allowUploadAvatar" boolean DEFAULT true NOT NULL,
	"maxAvatarSize" integer DEFAULT 2048 NOT NULL,
	"allowUploadCover" boolean DEFAULT true NOT NULL,
	"maxCoverSize" integer DEFAULT 5120 NOT NULL,
	"allowEditPersonalInfo" boolean DEFAULT true NOT NULL,
	"allowDeleteAccount" boolean DEFAULT true NOT NULL,
	"allowBrowseAnonymously" boolean DEFAULT true NOT NULL,
	"forceBrowseAnonymously" boolean DEFAULT false NOT NULL,
	"allowEditOwnContent" boolean DEFAULT true NOT NULL,
	"editOwnContentMinutes" integer,
	"allowDeleteOwnContent" boolean DEFAULT false NOT NULL,
	"allowHideOwnContent" boolean DEFAULT false NOT NULL,
	"allowCloseOwnContent" boolean DEFAULT false NOT NULL,
	"allowReact" boolean DEFAULT true NOT NULL,
	"allowReactOwnContent" boolean DEFAULT true NOT NULL,
	"maxReactionsPerItem" integer DEFAULT 1,
	"reactionsPerDay" integer,
	"allowMentions" boolean DEFAULT true NOT NULL,
	"maxMentionsPerItem" integer DEFAULT 25,
	"maxFollowing" integer DEFAULT 5000,
	"newMemberLinks" varchar(16) DEFAULT 'moderate' NOT NULL,
	"allowSuggestTags" boolean DEFAULT false NOT NULL,
	"bypassWordFilter" boolean DEFAULT false NOT NULL,
	"requireMfa" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_roles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_search_index" (
	"id" serial PRIMARY KEY,
	"pluginId" varchar(255) NOT NULL,
	"itemType" varchar(100) NOT NULL,
	"itemId" varchar(64) NOT NULL,
	"languageCode" varchar(32) DEFAULT '' NOT NULL,
	"stemmingLocale" varchar(32) DEFAULT 'en' NOT NULL,
	"authorIds" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"content" text DEFAULT '' NOT NULL,
	"tagIds" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"tagLabels" text DEFAULT '' NOT NULL,
	"search_vector" tsvector GENERATED ALWAYS AS (setweight(to_tsvector(CASE lower(split_part(coalesce(nullif("core_search_index"."languageCode", ''), "core_search_index"."stemmingLocale"), '-', 1)) WHEN 'da' THEN 'danish'::regconfig WHEN 'de' THEN 'german'::regconfig WHEN 'en' THEN 'english'::regconfig WHEN 'es' THEN 'spanish'::regconfig WHEN 'fi' THEN 'finnish'::regconfig WHEN 'fr' THEN 'french'::regconfig WHEN 'hu' THEN 'hungarian'::regconfig WHEN 'it' THEN 'italian'::regconfig WHEN 'nl' THEN 'dutch'::regconfig WHEN 'no' THEN 'norwegian'::regconfig WHEN 'pl' THEN 'polish'::regconfig WHEN 'pt' THEN 'portuguese'::regconfig WHEN 'ro' THEN 'romanian'::regconfig WHEN 'ru' THEN 'russian'::regconfig WHEN 'sv' THEN 'swedish'::regconfig WHEN 'tr' THEN 'turkish'::regconfig ELSE 'simple'::regconfig END, coalesce("core_search_index"."title", '')), 'A') || setweight(to_tsvector(CASE lower(split_part(coalesce(nullif("core_search_index"."languageCode", ''), "core_search_index"."stemmingLocale"), '-', 1)) WHEN 'da' THEN 'danish'::regconfig WHEN 'de' THEN 'german'::regconfig WHEN 'en' THEN 'english'::regconfig WHEN 'es' THEN 'spanish'::regconfig WHEN 'fi' THEN 'finnish'::regconfig WHEN 'fr' THEN 'french'::regconfig WHEN 'hu' THEN 'hungarian'::regconfig WHEN 'it' THEN 'italian'::regconfig WHEN 'nl' THEN 'dutch'::regconfig WHEN 'no' THEN 'norwegian'::regconfig WHEN 'pl' THEN 'polish'::regconfig WHEN 'pt' THEN 'portuguese'::regconfig WHEN 'ro' THEN 'romanian'::regconfig WHEN 'ru' THEN 'russian'::regconfig WHEN 'sv' THEN 'swedish'::regconfig WHEN 'tr' THEN 'turkish'::regconfig ELSE 'simple'::regconfig END, coalesce("core_search_index"."tagLabels", '')), 'B') || setweight(to_tsvector(CASE lower(split_part(coalesce(nullif("core_search_index"."languageCode", ''), "core_search_index"."stemmingLocale"), '-', 1)) WHEN 'da' THEN 'danish'::regconfig WHEN 'de' THEN 'german'::regconfig WHEN 'en' THEN 'english'::regconfig WHEN 'es' THEN 'spanish'::regconfig WHEN 'fi' THEN 'finnish'::regconfig WHEN 'fr' THEN 'french'::regconfig WHEN 'hu' THEN 'hungarian'::regconfig WHEN 'it' THEN 'italian'::regconfig WHEN 'nl' THEN 'dutch'::regconfig WHEN 'no' THEN 'norwegian'::regconfig WHEN 'pl' THEN 'polish'::regconfig WHEN 'pt' THEN 'portuguese'::regconfig WHEN 'ro' THEN 'romanian'::regconfig WHEN 'ru' THEN 'russian'::regconfig WHEN 'sv' THEN 'swedish'::regconfig WHEN 'tr' THEN 'turkish'::regconfig ELSE 'simple'::regconfig END, coalesce("core_search_index"."content", '')), 'B')) STORED NOT NULL,
	"containerType" varchar(100),
	"containerId" integer,
	"accessScopes" text[] DEFAULT '{}'::text[] NOT NULL,
	"url" text,
	"isPublic" boolean DEFAULT true NOT NULL,
	"isHidden" boolean DEFAULT false NOT NULL,
	"imageId" integer,
	"metadata" jsonb DEFAULT '{}' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp,
	"indexedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_search_index_item_unique" UNIQUE("itemType","itemId","languageCode")
);
--> statement-breakpoint
ALTER TABLE "core_search_index" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_search_popularity" (
	"itemType" varchar(100),
	"itemId" varchar(64),
	"logScore" double precision NOT NULL,
	"views" integer DEFAULT 0 NOT NULL,
	"clicks" integer DEFAULT 0 NOT NULL,
	"comments" integer DEFAULT 0 NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_search_popularity_pkey" PRIMARY KEY("itemType","itemId")
);
--> statement-breakpoint
ALTER TABLE "core_search_popularity" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_secrets" (
	"name" varchar(100) PRIMARY KEY,
	"value" text NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_secrets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_sessions" (
	"id" serial PRIMARY KEY,
	"token" varchar(255) NOT NULL UNIQUE,
	"userId" integer NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"expiresAt" timestamp NOT NULL,
	"identityConfirmedAt" timestamp,
	"deviceId" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_sessions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_sessions_known_devices" (
	"id" serial PRIMARY KEY,
	"publicId" varchar(32) NOT NULL UNIQUE,
	"ipAddress" varchar(40) NOT NULL,
	"userAgent" text NOT NULL,
	"lastSeen" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_sessions_known_devices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_users_known_devices" (
	"userId" integer,
	"deviceHash" varchar(64),
	"lastSignInAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_users_known_devices_pkey" PRIMARY KEY("userId","deviceHash")
);
--> statement-breakpoint
ALTER TABLE "core_users_known_devices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_site_navigation" (
	"id" integer PRIMARY KEY DEFAULT 1,
	"document" jsonb,
	"revision" integer DEFAULT 0 NOT NULL,
	"updatedById" integer,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_site_navigation" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_site_settings" (
	"id" integer PRIMARY KEY DEFAULT 1,
	"overrides" jsonb DEFAULT '{}' NOT NULL,
	"logoFileId" integer,
	"logoDarkFileId" integer,
	"faviconFileId" integer,
	"socialImageFileId" integer,
	"appIcon192FileId" integer,
	"appIcon512FileId" integer,
	"revision" integer DEFAULT 0 NOT NULL,
	"updatedById" integer,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_site_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_site_status" (
	"id" integer PRIMARY KEY DEFAULT 1,
	"offline" boolean DEFAULT false NOT NULL,
	"message" jsonb DEFAULT '[]' NOT NULL,
	"opensAt" timestamp with time zone,
	"showCountdown" boolean DEFAULT true NOT NULL,
	"changedAt" timestamp with time zone DEFAULT now() NOT NULL,
	"changedById" integer,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_site_status" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_content_tags" (
	"contentTypeId" varchar(100),
	"itemId" varchar(64),
	"tagId" integer,
	"position" smallint DEFAULT 0 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_content_tags_pkey" PRIMARY KEY("contentTypeId","itemId","tagId")
);
--> statement-breakpoint
ALTER TABLE "core_content_tags" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_tag_aliases" (
	"slug" varchar(80) PRIMARY KEY,
	"tagId" integer NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_tag_aliases" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_tags" (
	"id" serial PRIMARY KEY,
	"label" varchar(80) NOT NULL,
	"key" varchar(160) NOT NULL,
	"slug" varchar(80) NOT NULL,
	"status" varchar(16) DEFAULT 'active' NOT NULL,
	"mergedIntoId" integer,
	"recommended" boolean DEFAULT false NOT NULL,
	"roleIds" integer[],
	"createdBy" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_tags" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_update_lock" (
	"name" varchar(50) PRIMARY KEY,
	"owner" varchar(64),
	"expiresAt" timestamp,
	"lastManualAt" timestamp
);
--> statement-breakpoint
ALTER TABLE "core_update_lock" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_update_results" (
	"componentId" varchar(214) PRIMARY KEY,
	"sourceUrl" varchar(2048) NOT NULL,
	"channel" varchar(20),
	"versions" jsonb NOT NULL,
	"hasUnknownVersion" boolean DEFAULT false NOT NULL,
	"coreVersion" varchar(256),
	"result" jsonb,
	"lastAttemptAt" timestamp NOT NULL,
	"lastSuccessAt" timestamp,
	"lastError" jsonb
);
--> statement-breakpoint
ALTER TABLE "core_update_results" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_update_sources" (
	"url" varchar(2048) PRIMARY KEY,
	"etag" varchar(512),
	"lastModified" varchar(128),
	"document" jsonb,
	"lastAttemptAt" timestamp NOT NULL,
	"lastSuccessAt" timestamp,
	"lastError" jsonb
);
--> statement-breakpoint
ALTER TABLE "core_update_sources" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_user_blocks" (
	"userId" integer,
	"blockedUserId" integer,
	"level" varchar(8) NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_user_blocks_pkey" PRIMARY KEY("userId","blockedUserId")
);
--> statement-breakpoint
ALTER TABLE "core_user_blocks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_user_follows" (
	"followerId" integer,
	"followingId" integer,
	"inApp" boolean NOT NULL,
	"email" varchar(20) NOT NULL,
	"anonymous" boolean DEFAULT false NOT NULL,
	"followedAt" timestamp DEFAULT now() NOT NULL,
	"deliverFrom" timestamp,
	"unfollowedAt" timestamp,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_user_follows_pkey" PRIMARY KEY("followerId","followingId")
);
--> statement-breakpoint
ALTER TABLE "core_user_follows" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_password_attempts" (
	"identifier" varchar(64) PRIMARY KEY,
	"attempts" integer NOT NULL,
	"retryAt" timestamp NOT NULL,
	"expiresAt" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_password_attempts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_sso_attempts" (
	"id" serial PRIMARY KEY,
	"stateHash" varchar(64) NOT NULL UNIQUE,
	"bindingHash" varchar(64) NOT NULL,
	"providerId" varchar(255) NOT NULL,
	"codeVerifier" varchar(128) NOT NULL,
	"nonce" varchar(128) NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"expiresAt" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_sso_attempts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_sso_pending" (
	"id" serial PRIMARY KEY,
	"tokenHash" varchar(64) NOT NULL UNIQUE,
	"providerId" varchar(255) NOT NULL,
	"providerAccountId" varchar(255) NOT NULL,
	"providerUsername" varchar(255),
	"profile" jsonb,
	"email" varchar(255),
	"confirmHash" varchar(64),
	"confirmExpiresAt" timestamp,
	"confirmSends" integer DEFAULT 0 NOT NULL,
	"confirmSentAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"expiresAt" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_sso_pending" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_users" (
	"id" serial PRIMARY KEY,
	"nameCode" varchar(255) NOT NULL UNIQUE,
	"name" varchar(255) NOT NULL UNIQUE,
	"email" varchar(255) NOT NULL UNIQUE,
	"firstName" varchar(128),
	"lastName" varchar(128),
	"phone" varchar(32),
	"headline" varchar(100),
	"showRealName" boolean DEFAULT false NOT NULL,
	"password" varchar,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"newsletter" boolean DEFAULT false NOT NULL,
	"avatarColor" varchar(6) NOT NULL,
	"emailVerified" boolean DEFAULT false NOT NULL,
	"roleId" integer NOT NULL,
	"birthday" timestamp,
	"timeZone" varchar(64),
	"ipAddress" varchar(40),
	"language" varchar(32) DEFAULT 'en' NOT NULL,
	"avatarId" integer,
	"coverId" integer,
	"lastSeenAt" timestamp,
	"hideOnlineStatus" boolean DEFAULT false NOT NULL,
	"autoTranslateContent" boolean,
	"reputation" integer DEFAULT 0 NOT NULL,
	"allowFollowers" boolean DEFAULT true NOT NULL,
	"showFollows" boolean DEFAULT true NOT NULL,
	"followersCount" integer DEFAULT 0 NOT NULL,
	"followingCount" integer DEFAULT 0 NOT NULL,
	"authRevision" integer DEFAULT 0 NOT NULL,
	"mfaRotationState" varchar(16),
	CONSTRAINT "core_users_mfa_rotation_state_check" CHECK ("mfaRotationState" IN ('required', 'completed', 'reset'))
);
--> statement-breakpoint
ALTER TABLE "core_users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_users_confirm_emails" (
	"id" serial PRIMARY KEY,
	"userId" integer NOT NULL,
	"token" varchar(100) NOT NULL UNIQUE,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"expiresAt" timestamp NOT NULL,
	"ipAddress" varchar(40) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_users_confirm_emails" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_users_forgot_password" (
	"id" serial PRIMARY KEY,
	"userId" integer NOT NULL UNIQUE,
	"token" varchar(100) NOT NULL UNIQUE,
	"ipAddress" varchar(40) NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"expiresAt" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_users_forgot_password" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_users_role_grants" (
	"id" serial PRIMARY KEY,
	"userId" integer NOT NULL,
	"roleId" integer NOT NULL,
	"slot" varchar(16) NOT NULL,
	"source" varchar(16) NOT NULL,
	"sourceRef" varchar(64),
	"previousRoleId" integer,
	"note" varchar(500),
	"startsAt" timestamp DEFAULT now() NOT NULL,
	"expiresAt" timestamp,
	"remindedAt" timestamp,
	"createdById" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"endedAt" timestamp,
	"endReason" varchar(16),
	"endedById" integer
);
--> statement-breakpoint
ALTER TABLE "core_users_role_grants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_users_secondary_roles" (
	"userId" integer,
	"roleId" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"grantId" integer,
	CONSTRAINT "core_users_secondary_roles_pkey" PRIMARY KEY("userId","roleId")
);
--> statement-breakpoint
ALTER TABLE "core_users_secondary_roles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_users_sso" (
	"userId" integer NOT NULL,
	"providerId" varchar(255) NOT NULL,
	"providerAccountId" varchar(255) NOT NULL,
	"providerEmail" varchar(255),
	"providerUsername" varchar(255),
	"syncOnSignIn" boolean DEFAULT false NOT NULL,
	"avatarSourceUrl" varchar(2048),
	"avatarSha256" varchar(64),
	"avatarFileId" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_users_sso_provider_account_key" UNIQUE("providerId","providerAccountId"),
	CONSTRAINT "core_users_sso_user_provider_key" UNIQUE("userId","providerId")
);
--> statement-breakpoint
ALTER TABLE "core_users_sso" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_users_sso_operations" (
	"id" serial PRIMARY KEY,
	"tokenHash" varchar(64) UNIQUE,
	"userId" integer NOT NULL,
	"providerId" varchar(255) NOT NULL,
	"intent" varchar(16) NOT NULL,
	"fields" varchar(32)[] DEFAULT '{}'::varchar(32)[] NOT NULL,
	"providerAccountId" varchar(255),
	"preview" jsonb,
	"codeVerifier" varchar(128),
	"nonce" varchar(128),
	"authRevision" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"expiresAt" timestamp NOT NULL,
	CONSTRAINT "core_users_sso_operations_intent_check" CHECK ("intent" IN ('link', 'import', 'sync', 'preview'))
);
--> statement-breakpoint
ALTER TABLE "core_users_sso_operations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_users_sso_profile_sources" (
	"userId" integer,
	"field" varchar(32),
	"providerId" varchar(255) NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_users_sso_profile_sources_pkey" PRIMARY KEY("userId","field"),
	CONSTRAINT "core_users_sso_profile_sources_field_check" CHECK ("field" IN ('avatar', 'firstName', 'lastName'))
);
--> statement-breakpoint
ALTER TABLE "core_users_sso_profile_sources" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_moderation_role_sanctions" (
	"id" serial PRIMARY KEY,
	"roleId" integer NOT NULL,
	"type" varchar(32) NOT NULL,
	"startsAt" timestamp DEFAULT now() NOT NULL,
	"endsAt" timestamp,
	"reason" varchar(1000),
	"idempotencyKey" varchar(64),
	"systemRequestKey" varchar(255) UNIQUE,
	"createdById" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"revokedAt" timestamp,
	"revokedById" integer,
	"revokeReason" varchar(2000),
	CONSTRAINT "core_moderation_role_sanctions_idempotency_key" UNIQUE("createdById","idempotencyKey")
);
--> statement-breakpoint
ALTER TABLE "core_moderation_role_sanctions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_moderation_sanctions" (
	"id" serial PRIMARY KEY,
	"userId" integer NOT NULL,
	"type" varchar(32) NOT NULL,
	"source" varchar(32) NOT NULL,
	"startsAt" timestamp DEFAULT now() NOT NULL,
	"endsAt" timestamp,
	"warningId" integer UNIQUE,
	"thresholdId" integer,
	"thresholdSnapshot" jsonb,
	"createdById" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"reason" varchar(1000),
	"idempotencyKey" varchar(64),
	"systemRequestKey" varchar(255) UNIQUE,
	"revokedAt" timestamp,
	"revokedById" integer,
	"revokeReason" text,
	CONSTRAINT "core_moderation_sanctions_idempotency_key" UNIQUE("createdById","idempotencyKey")
);
--> statement-breakpoint
ALTER TABLE "core_moderation_sanctions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_moderation_warning_reasons" (
	"id" serial PRIMARY KEY,
	"points" integer DEFAULT 0 NOT NULL,
	"expiresAfterHours" integer,
	"enabled" boolean DEFAULT true NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_moderation_warning_reasons" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_moderation_warning_thresholds" (
	"id" serial PRIMARY KEY,
	"points" integer NOT NULL,
	"action" varchar(32) NOT NULL,
	"durationMinutes" integer,
	"enabled" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_moderation_warning_thresholds" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_moderation_warnings" (
	"id" serial PRIMARY KEY,
	"userId" integer NOT NULL,
	"issuedById" integer,
	"reasonId" integer,
	"reasonSnapshot" jsonb,
	"points" integer NOT NULL,
	"defaultPoints" integer,
	"overrideNote" text,
	"message" jsonb NOT NULL,
	"staffNote" jsonb,
	"issuedAt" timestamp DEFAULT now() NOT NULL,
	"expiresAt" timestamp,
	"pointsBefore" integer DEFAULT 0 NOT NULL,
	"pointsAfter" integer DEFAULT 0 NOT NULL,
	"pluginId" varchar(100),
	"targetType" varchar(100),
	"targetId" varchar(64),
	"scopeFamily" varchar(100),
	"scopeId" varchar(64),
	"contentSnapshot" jsonb,
	"reportId" integer,
	"idempotencyKey" varchar(64),
	"revokedAt" timestamp,
	"revokedById" integer,
	"revokeReason" text,
	CONSTRAINT "core_moderation_warnings_idempotency_key" UNIQUE("issuedById","idempotencyKey")
);
--> statement-breakpoint
ALTER TABLE "core_moderation_warnings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "blog_categories" (
	"id" serial PRIMARY KEY,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"color" varchar(50)
);
--> statement-breakpoint
ALTER TABLE "blog_categories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "blog_categories_translations" (
	"itemId" integer,
	"languageId" integer,
	"version" integer DEFAULT 1 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"name" varchar(100) NOT NULL,
	"friendlyUrl" varchar(255) NOT NULL,
	CONSTRAINT "blog_categories_translations_item_id_language_id_pk" PRIMARY KEY("itemId","languageId")
);
--> statement-breakpoint
ALTER TABLE "blog_categories_translations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "blog_comments" (
	"id" serial PRIMARY KEY,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"publishedAt" timestamp,
	"status" varchar(32) DEFAULT 'draft' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"hiddenAt" timestamp,
	"hiddenBy" integer,
	"hiddenReason" varchar(500),
	"deletedAt" timestamp,
	"deletedBy" integer,
	"slug" varchar(160) NOT NULL,
	"body" jsonb NOT NULL,
	"author" integer,
	"article" integer NOT NULL,
	"parent" integer
);
--> statement-breakpoint
ALTER TABLE "blog_comments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "blog_posts" (
	"id" serial PRIMARY KEY,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"publishedAt" timestamp,
	"status" varchar(32) DEFAULT 'draft' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"hiddenAt" timestamp,
	"hiddenBy" integer,
	"hiddenReason" varchar(500),
	"coverImage" integer
);
--> statement-breakpoint
ALTER TABLE "blog_posts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "blog_posts_author_id" (
	"itemId" integer,
	"relatedItemId" integer,
	"position" integer NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "blog_posts_author_id_pk" PRIMARY KEY("itemId","relatedItemId")
);
--> statement-breakpoint
ALTER TABLE "blog_posts_author_id" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "blog_posts_category_id" (
	"itemId" integer,
	"relatedItemId" integer,
	"position" integer NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "blog_posts_category_id_pk" PRIMARY KEY("itemId","relatedItemId")
);
--> statement-breakpoint
ALTER TABLE "blog_posts_category_id" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "blog_posts_translations" (
	"itemId" integer,
	"languageId" integer,
	"version" integer DEFAULT 1 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"publishedAt" timestamp,
	"status" varchar(32) DEFAULT 'draft' NOT NULL,
	"title" varchar(255) NOT NULL,
	"friendlyUrl" varchar(255) NOT NULL,
	"content" jsonb NOT NULL,
	"coverImageAlt" varchar(255),
	CONSTRAINT "blog_posts_translations_item_id_language_id_pk" PRIMARY KEY("itemId","languageId")
);
--> statement-breakpoint
ALTER TABLE "blog_posts_translations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forum_comments" (
	"id" serial PRIMARY KEY,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"publishedAt" timestamp,
	"status" varchar(32) DEFAULT 'draft' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"hiddenAt" timestamp,
	"hiddenBy" integer,
	"hiddenReason" varchar(500),
	"deletedAt" timestamp,
	"deletedBy" integer,
	"slug" varchar(160) NOT NULL,
	"body" jsonb NOT NULL,
	"author" integer,
	"topic" integer NOT NULL,
	"parent" integer
);
--> statement-breakpoint
ALTER TABLE "forum_comments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forum_comments_attributions" (
	"itemId" integer,
	"field" varchar(100),
	"state" varchar(16) NOT NULL,
	"name" varchar(255),
	"revision" integer DEFAULT 1 NOT NULL,
	"anonymizedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "forum_comments_attributions_pk" PRIMARY KEY("itemId","field"),
	CONSTRAINT "forum_comments_attributions_name_check" CHECK (("state" = 'guest') = ("name" IS NOT NULL)),
	CONSTRAINT "forum_comments_attributions_anonymized_check" CHECK (CASE WHEN "anonymizedAt" IS NULL THEN "state" <> 'anonymous' ELSE "state" IN ('anonymous', 'withdrawn') END)
);
--> statement-breakpoint
ALTER TABLE "forum_comments_attributions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forum_comments_file_bindings" (
	"id" serial PRIMARY KEY,
	"itemId" integer NOT NULL,
	"field" varchar(100) NOT NULL,
	"languageId" integer,
	"fileId" integer NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"revokedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "forum_comments_file_bindings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forum_topic_pins" (
	"topicId" integer PRIMARY KEY,
	"pinnedById" integer,
	"pinnedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "forum_topic_pins" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forum_poll_ballots" (
	"pollId" integer,
	"userId" integer,
	"revision" integer DEFAULT 1 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "forum_poll_ballots_pkey" PRIMARY KEY("pollId","userId")
);
--> statement-breakpoint
ALTER TABLE "forum_poll_ballots" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forum_poll_options" (
	"id" serial PRIMARY KEY,
	"pollId" integer NOT NULL,
	"position" smallint NOT NULL,
	"label" varchar(100) NOT NULL,
	CONSTRAINT "forum_poll_options_poll_id_id_key" UNIQUE("pollId","id")
);
--> statement-breakpoint
ALTER TABLE "forum_poll_options" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forum_poll_selections" (
	"pollId" integer,
	"userId" integer,
	"optionId" integer,
	CONSTRAINT "forum_poll_selections_pkey" PRIMARY KEY("pollId","userId","optionId")
);
--> statement-breakpoint
ALTER TABLE "forum_poll_selections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forum_polls" (
	"id" serial PRIMARY KEY,
	"topicId" integer NOT NULL UNIQUE,
	"question" varchar(200) NOT NULL,
	"mode" varchar(16) NOT NULL,
	"maxChoices" smallint DEFAULT 1 NOT NULL,
	"allowVoteChange" boolean DEFAULT false NOT NULL,
	"results" varchar(16) DEFAULT 'after_vote' NOT NULL,
	"closesAt" timestamp,
	"closedAt" timestamp,
	"closedById" integer,
	"suppressedAt" timestamp,
	"suppressedById" integer,
	"heldAt" timestamp,
	"proposed" jsonb,
	"proposedAt" timestamp,
	"proposalRequirement" varchar(32),
	"version" integer DEFAULT 1 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "forum_polls_mode_check" CHECK ("mode" IN ('single', 'multiple')),
	CONSTRAINT "forum_polls_results_check" CHECK ("results" IN ('always', 'after_vote', 'after_close')),
	CONSTRAINT "forum_polls_max_choices_check" CHECK ("maxChoices" BETWEEN 1 AND 10)
);
--> statement-breakpoint
ALTER TABLE "forum_polls" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forum_read_markers" (
	"userId" integer PRIMARY KEY,
	"allReadAt" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "forum_read_markers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forum_topic_reads" (
	"userId" integer,
	"topicId" integer,
	"commentCount" integer NOT NULL,
	"readAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "forum_topic_reads_pkey" PRIMARY KEY("userId","topicId")
);
--> statement-breakpoint
ALTER TABLE "forum_topic_reads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forum_topic_solutions" (
	"topicId" integer PRIMARY KEY,
	"commentId" integer,
	"selectedById" integer,
	"selectedAt" timestamp DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "forum_topic_solutions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forum_topics" (
	"id" serial PRIMARY KEY,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"publishedAt" timestamp,
	"status" varchar(32) DEFAULT 'draft' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"hiddenAt" timestamp,
	"hiddenBy" integer,
	"hiddenReason" varchar(500),
	"closedAt" timestamp,
	"closedBy" integer,
	"title" varchar(200) NOT NULL,
	"slug" varchar(160) NOT NULL,
	"body" jsonb NOT NULL,
	"author" integer,
	"forum" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "forum_topics" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forum_topics_attributions" (
	"itemId" integer,
	"field" varchar(100),
	"state" varchar(16) NOT NULL,
	"name" varchar(255),
	"revision" integer DEFAULT 1 NOT NULL,
	"anonymizedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "forum_topics_attributions_pk" PRIMARY KEY("itemId","field"),
	CONSTRAINT "forum_topics_attributions_name_check" CHECK (("state" = 'guest') = ("name" IS NOT NULL)),
	CONSTRAINT "forum_topics_attributions_anonymized_check" CHECK (CASE WHEN "anonymizedAt" IS NULL THEN "state" <> 'anonymous' ELSE "state" IN ('anonymous', 'withdrawn') END)
);
--> statement-breakpoint
ALTER TABLE "forum_topics_attributions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forum_topics_file_bindings" (
	"id" serial PRIMARY KEY,
	"itemId" integer NOT NULL,
	"field" varchar(100) NOT NULL,
	"languageId" integer,
	"fileId" integer NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"revokedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "forum_topics_file_bindings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE UNIQUE INDEX "core_users_deletions_pending_user_unique" ON "core_users_deletions" ("userId") WHERE "status" = 'pending';--> statement-breakpoint
CREATE INDEX "core_users_deletions_status_scheduled_idx" ON "core_users_deletions" ("status","scheduledAt");--> statement-breakpoint
CREATE INDEX "core_users_deletions_erased_user_idx" ON "core_users_deletions" ("erasedUserId");--> statement-breakpoint
CREATE INDEX "core_users_deletions_created_at_id_idx" ON "core_users_deletions" ("createdAt","id");--> statement-breakpoint
CREATE INDEX "core_user_account_holds_unreleased_idx" ON "core_user_account_holds" ("userId") WHERE "releasedAt" IS NULL;--> statement-breakpoint
CREATE INDEX "core_user_account_holds_user_id_idx" ON "core_user_account_holds" ("userId","createdAt");--> statement-breakpoint
CREATE INDEX "core_admin_permissions_role_id_idx" ON "core_admin_permissions" ("roleId");--> statement-breakpoint
CREATE INDEX "core_admin_permissions_user_id_idx" ON "core_admin_permissions" ("userId");--> statement-breakpoint
CREATE INDEX "core_admin_permissions_updated_at_id_idx" ON "core_admin_permissions" ("updatedAt","id");--> statement-breakpoint
CREATE INDEX "core_admin_sessions_user_id_idx" ON "core_admin_sessions" ("userId");--> statement-breakpoint
CREATE INDEX "core_admin_sessions_device_id_idx" ON "core_admin_sessions" ("deviceId");--> statement-breakpoint
CREATE INDEX "core_admin_sessions_expires_at_idx" ON "core_admin_sessions" ("expiresAt");--> statement-breakpoint
CREATE UNIQUE INDEX "core_ai_budget_periods_scope_unique" ON "core_ai_budget_periods" ("scopeKey","periodStart");--> statement-breakpoint
CREATE INDEX "core_ai_calls_run_idx" ON "core_ai_calls" ("runId");--> statement-breakpoint
CREATE INDEX "core_ai_calls_reconcile_idx" ON "core_ai_calls" ("costSource","reconciledAt");--> statement-breakpoint
CREATE UNIQUE INDEX "core_ai_cost_adjustments_call_unique" ON "core_ai_cost_adjustments" ("callId");--> statement-breakpoint
CREATE UNIQUE INDEX "core_ai_reservations_run_period_unique" ON "core_ai_reservations" ("runId","budgetPeriodId");--> statement-breakpoint
CREATE INDEX "core_ai_reservations_status_idx" ON "core_ai_reservations" ("status");--> statement-breakpoint
CREATE INDEX "core_ai_runs_user_created_idx" ON "core_ai_runs" ("userId","createdAt");--> statement-breakpoint
CREATE INDEX "core_ai_runs_user_id_idx" ON "core_ai_runs" ("userId","id");--> statement-breakpoint
CREATE INDEX "core_ai_runs_created_idx" ON "core_ai_runs" ("createdAt","id");--> statement-breakpoint
CREATE INDEX "core_ai_runs_action_created_idx" ON "core_ai_runs" ("actionKey","createdAt");--> statement-breakpoint
CREATE INDEX "core_ai_runs_status_idx" ON "core_ai_runs" ("status","leaseExpiresAt");--> statement-breakpoint
CREATE UNIQUE INDEX "core_ai_runs_idempotency_unique" ON "core_ai_runs" ("actorType","userId","idempotencyKey") WHERE "idempotencyKey" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "core_ai_translation_sources_unique" ON "core_ai_translation_sources" ("contentTypeId","itemId","locale","field");--> statement-breakpoint
CREATE INDEX "core_audit_logs_created_at_id_idx" ON "core_audit_logs" ("createdAt","id");--> statement-breakpoint
CREATE INDEX "core_audit_logs_actor_idx" ON "core_audit_logs" ("actorId","createdAt");--> statement-breakpoint
CREATE INDEX "core_audit_logs_plugin_idx" ON "core_audit_logs" ("pluginId","createdAt");--> statement-breakpoint
CREATE INDEX "core_audit_logs_action_idx" ON "core_audit_logs" ("action","createdAt");--> statement-breakpoint
CREATE INDEX "core_audit_logs_area_idx" ON "core_audit_logs" ("area","createdAt");--> statement-breakpoint
CREATE INDEX "core_audit_logs_target_idx" ON "core_audit_logs" ("pluginId","targetType","targetId","createdAt");--> statement-breakpoint
CREATE INDEX "core_audit_logs_scope_idx" ON "core_audit_logs" ("scopeFamily","scopeId","createdAt");--> statement-breakpoint
CREATE INDEX "core_content_access_rule_roles_role_id_idx" ON "core_content_access_rule_roles" ("roleId");--> statement-breakpoint
CREATE UNIQUE INDEX "core_content_access_rules_scope_action_key" ON "core_content_access_rules" ("family","scopeId","action");--> statement-breakpoint
CREATE INDEX "core_content_activity_item_idx" ON "core_content_activity" ("contentTypeId","itemId","createdAt");--> statement-breakpoint
CREATE INDEX "core_content_activity_actor_idx" ON "core_content_activity" ("actorId");--> statement-breakpoint
CREATE UNIQUE INDEX "core_content_containers_definition_slug_key" ON "core_content_containers" ("definitionId","slug");--> statement-breakpoint
CREATE INDEX "core_content_containers_definition_parent_position_idx" ON "core_content_containers" ("definitionId","parentId","position");--> statement-breakpoint
CREATE INDEX "core_content_containers_parent_idx" ON "core_content_containers" ("parentId");--> statement-breakpoint
CREATE UNIQUE INDEX "core_content_documents_doc_unique" ON "core_content_documents" ("contentTypeId","itemId","field","language");--> statement-breakpoint
CREATE INDEX "core_content_documents_file_ids_idx" ON "core_content_documents" USING gin ("fileIds");--> statement-breakpoint
CREATE INDEX "core_content_documents_unindexed_idx" ON "core_content_documents" ("id") WHERE ("fileIds" is null);--> statement-breakpoint
CREATE INDEX "core_content_documents_updated_at_idx" ON "core_content_documents" ("updatedAt");--> statement-breakpoint
CREATE INDEX "core_content_documents_updated_by_idx" ON "core_content_documents" ("updatedBy");--> statement-breakpoint
CREATE UNIQUE INDEX "core_content_drafts_key_unique" ON "core_content_drafts" ("contentTypeId","itemId","language");--> statement-breakpoint
CREATE INDEX "core_content_drafts_updated_at_idx" ON "core_content_drafts" ("updatedAt");--> statement-breakpoint
CREATE INDEX "core_content_drafts_updated_by_idx" ON "core_content_drafts" ("updatedBy");--> statement-breakpoint
CREATE UNIQUE INDEX "core_content_field_locks_key_unique" ON "core_content_field_locks" ("contentTypeId","itemId","field","language");--> statement-breakpoint
CREATE INDEX "core_content_field_locks_expires_at_idx" ON "core_content_field_locks" ("expiresAt");--> statement-breakpoint
CREATE INDEX "core_content_field_locks_user_id_idx" ON "core_content_field_locks" ("userId");--> statement-breakpoint
CREATE UNIQUE INDEX "core_moderation_word_filters_pattern_idx" ON "core_moderation_word_filters" ("pattern","match");--> statement-breakpoint
CREATE INDEX "core_content_follows_active_idx" ON "core_content_follows" ("contentTypeId","itemId","userId") WHERE "unfollowedAt" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "core_content_submissions_pending_key" ON "core_content_submissions" ("contentTypeId","itemId") WHERE "status" = 'pending';--> statement-breakpoint
CREATE INDEX "core_content_submissions_queue_idx" ON "core_content_submissions" ("status","contentTypeId","containerId","createdAt");--> statement-breakpoint
CREATE INDEX "core_content_submissions_item_idx" ON "core_content_submissions" ("contentTypeId","itemId");--> statement-breakpoint
CREATE INDEX "core_content_submissions_author_idx" ON "core_content_submissions" ("authorId","createdAt");--> statement-breakpoint
CREATE UNIQUE INDEX "core_content_ai_translation_jobs_key_unique" ON "core_content_ai_translation_jobs" ("targetKind","contentTypeId","recordId","field","sourceFingerprint","targetLocale");--> statement-breakpoint
CREATE INDEX "core_content_ai_translation_jobs_status_idx" ON "core_content_ai_translation_jobs" ("status","availableAt");--> statement-breakpoint
CREATE INDEX "core_content_ai_translation_jobs_requester_idx" ON "core_content_ai_translation_jobs" ("requestedBy","requestedAt");--> statement-breakpoint
CREATE UNIQUE INDEX "core_content_ai_translations_key_unique" ON "core_content_ai_translations" ("targetKind","contentTypeId","recordId","field","sourceFingerprint","targetLocale");--> statement-breakpoint
CREATE INDEX "core_content_ai_translations_record_idx" ON "core_content_ai_translations" ("contentTypeId","recordId");--> statement-breakpoint
CREATE INDEX "core_content_ai_translations_superseded_idx" ON "core_content_ai_translations" ("supersededAt") WHERE "supersededAt" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "core_content_file_refs_unique" ON "core_content_file_refs" ("revisionId","fileId");--> statement-breakpoint
CREATE INDEX "core_content_file_refs_file_id_idx" ON "core_content_file_refs" ("fileId");--> statement-breakpoint
CREATE UNIQUE INDEX "core_content_revisions_item_version_unique" ON "core_content_revisions" ("contentTypeId","itemId","version") WHERE "languageId" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "core_content_revisions_translation_version_unique" ON "core_content_revisions" ("contentTypeId","itemId","languageId","version") WHERE "languageId" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "core_content_revisions_language_idx" ON "core_content_revisions" ("contentTypeId","itemId","languageId","version");--> statement-breakpoint
CREATE INDEX "core_content_revisions_plugin_id_idx" ON "core_content_revisions" ("pluginId");--> statement-breakpoint
CREATE INDEX "core_content_revisions_actor_user_id_idx" ON "core_content_revisions" ("actorUserId");--> statement-breakpoint
CREATE UNIQUE INDEX "core_content_schedules_active_unique" ON "core_content_schedules" ("contentTypeId","itemId","action") WHERE status = 'pending';--> statement-breakpoint
CREATE INDEX "core_content_schedules_due_idx" ON "core_content_schedules" ("status","scheduledFor");--> statement-breakpoint
CREATE INDEX "core_content_schedules_item_idx" ON "core_content_schedules" ("contentTypeId","itemId");--> statement-breakpoint
CREATE INDEX "core_content_schedules_plugin_id_idx" ON "core_content_schedules" ("pluginId");--> statement-breakpoint
CREATE INDEX "core_content_schedules_created_by_idx" ON "core_content_schedules" ("createdBy");--> statement-breakpoint
CREATE UNIQUE INDEX "core_content_slug_history_shared_unique" ON "core_content_slug_history" ("contentTypeId","slug") WHERE "languageId" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "core_content_slug_history_locale_unique" ON "core_content_slug_history" ("contentTypeId","languageId","slug") WHERE "languageId" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "core_content_slug_history_item_idx" ON "core_content_slug_history" ("contentTypeId","itemId","languageId");--> statement-breakpoint
CREATE INDEX "core_content_slug_history_plugin_id_idx" ON "core_content_slug_history" ("pluginId");--> statement-breakpoint
CREATE INDEX "core_cron_last_run_id_idx" ON "core_cron" ("lastRun","id");--> statement-breakpoint
CREATE INDEX "core_admin_dashboard_user_id_idx" ON "core_admin_dashboard" ("userId");--> statement-breakpoint
CREATE INDEX "core_files_user_created_at_id_idx" ON "core_files" ("userId","createdAt","id");--> statement-breakpoint
CREATE INDEX "core_files_created_at_id_idx" ON "core_files" ("createdAt","id");--> statement-breakpoint
CREATE UNIQUE INDEX "core_files_alt_file_language_unique" ON "core_files_alt" ("fileId","languageCode");--> statement-breakpoint
CREATE UNIQUE INDEX "core_files_alt_analysis_file_unique" ON "core_files_alt_analysis" ("fileId","fileFingerprint");--> statement-breakpoint
CREATE INDEX "core_files_alt_state_status_idx" ON "core_files_alt_state" ("status") WHERE status <> 'completed';--> statement-breakpoint
CREATE INDEX "core_oauth_attempts_expires_idx" ON "core_oauth_attempts" ("expiresAt");--> statement-breakpoint
CREATE INDEX "core_oauth_attempts_owner_idx" ON "core_oauth_attempts" ("ownerId","provider");--> statement-breakpoint
CREATE INDEX "core_oauth_grant_provider_idx" ON "core_users_oauth_grants" ("provider","accountId");--> statement-breakpoint
CREATE INDEX "core_oauth_permission_plugin_idx" ON "core_users_oauth_permissions" ("plugin","provider","permission");--> statement-breakpoint
CREATE INDEX "core_languages_name_idx" ON "core_languages" ("name");--> statement-breakpoint
CREATE INDEX "core_languages_words_lang_code_idx" ON "core_languages_words" ("languageCode");--> statement-breakpoint
CREATE INDEX "core_languages_words_lookup_idx" ON "core_languages_words" ("tableName","pluginCode","variable","itemId");--> statement-breakpoint
CREATE INDEX "core_legal_acceptances_version_idx" ON "core_legal_acceptances" ("versionId");--> statement-breakpoint
CREATE UNIQUE INDEX "core_legal_email_deliveries_version_user_key" ON "core_legal_email_deliveries" ("versionId","userId");--> statement-breakpoint
CREATE INDEX "core_legal_email_deliveries_due_idx" ON "core_legal_email_deliveries" ("status","nextAttemptAt");--> statement-breakpoint
CREATE INDEX "core_legal_email_deliveries_user_idx" ON "core_legal_email_deliveries" ("userId");--> statement-breakpoint
CREATE UNIQUE INDEX "core_legal_versions_kind_version_key" ON "core_legal_versions" ("kind","version");--> statement-breakpoint
CREATE UNIQUE INDEX "core_legal_versions_request_key" ON "core_legal_versions" ("requestKey");--> statement-breakpoint
CREATE INDEX "core_logs_created_at_id_idx" ON "core_logs" ("createdAt","id");--> statement-breakpoint
CREATE INDEX "core_logs_user_id_idx" ON "core_logs" ("userId");--> statement-breakpoint
CREATE UNIQUE INDEX "core_mentions_target_user_idx" ON "core_mentions" ("pluginId","targetType","targetId","userId");--> statement-breakpoint
CREATE INDEX "core_mentions_user_id_idx" ON "core_mentions" ("userId","createdAt");--> statement-breakpoint
CREATE INDEX "core_mentions_event_id_idx" ON "core_mentions" ("eventId");--> statement-breakpoint
CREATE INDEX "core_mfa_challenges_expires_at_idx" ON "core_mfa_challenges" ("expiresAt");--> statement-breakpoint
CREATE INDEX "core_users_mfa_recovery_codes_user_id_idx" ON "core_users_mfa_recovery_codes" ("userId");--> statement-breakpoint
CREATE INDEX "core_moderation_report_events_report_idx" ON "core_moderation_report_events" ("reportId","id");--> statement-breakpoint
CREATE INDEX "core_moderation_report_reasons_position_idx" ON "core_moderation_report_reasons" ("position");--> statement-breakpoint
CREATE INDEX "core_moderation_reports_target_idx" ON "core_moderation_reports" ("pluginId","targetType","targetId");--> statement-breakpoint
CREATE INDEX "core_moderation_reports_status_idx" ON "core_moderation_reports" ("status","createdAt");--> statement-breakpoint
CREATE INDEX "core_moderation_reports_board_idx" ON "core_moderation_reports" ("status",(coalesce("boardRank", extract(epoch from "createdAt"))),"id");--> statement-breakpoint
CREATE INDEX "core_moderation_reports_rank_idx" ON "core_moderation_reports" ((coalesce("boardRank", extract(epoch from "createdAt"))),"id");--> statement-breakpoint
CREATE INDEX "core_moderation_reports_created_at_id_idx" ON "core_moderation_reports" ("createdAt","id");--> statement-breakpoint
CREATE INDEX "core_moderation_reports_assignee_idx" ON "core_moderation_reports" ("assigneeId");--> statement-breakpoint
CREATE INDEX "core_moderation_reports_reporter_idx" ON "core_moderation_reports" ("reporterId","createdAt");--> statement-breakpoint
CREATE INDEX "core_moderation_reports_scope_idx" ON "core_moderation_reports" ("scopeFamily","scopeId");--> statement-breakpoint
CREATE INDEX "core_moderators_permissions_role_id_idx" ON "core_moderators_permissions" ("roleId");--> statement-breakpoint
CREATE INDEX "core_moderators_permissions_user_id_idx" ON "core_moderators_permissions" ("userId");--> statement-breakpoint
CREATE INDEX "core_moderators_permissions_updated_at_id_idx" ON "core_moderators_permissions" ("updatedAt","id");--> statement-breakpoint
CREATE INDEX "core_notification_deliveries_claim_idx" ON "core_notification_deliveries" ("availableAt","id") WHERE status = 'pending';--> statement-breakpoint
CREATE INDEX "core_notification_deliveries_status_idx" ON "core_notification_deliveries" ("status","id");--> statement-breakpoint
CREATE INDEX "core_notification_deliveries_user_idx" ON "core_notification_deliveries" ("userId");--> statement-breakpoint
CREATE INDEX "core_notification_deliveries_event_idx" ON "core_notification_deliveries" ("eventId") WHERE "eventId" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "core_notification_events_idempotency_unique" ON "core_notification_events" ("pluginId","type","idempotencyKey");--> statement-breakpoint
CREATE INDEX "core_notification_events_status_idx" ON "core_notification_events" ("status","id");--> statement-breakpoint
CREATE INDEX "core_notification_events_created_at_idx" ON "core_notification_events" ("createdAt");--> statement-breakpoint
CREATE INDEX "core_notification_receipts_notification_idx" ON "core_notification_receipts" ("notificationId","seq");--> statement-breakpoint
CREATE INDEX "core_notification_receipts_user_idx" ON "core_notification_receipts" ("userId");--> statement-breakpoint
CREATE INDEX "core_notification_receipts_email_pending_idx" ON "core_notification_receipts" ("userId","createdAt") WHERE "emailPending" = true AND "emailDeliveryId" IS NULL;--> statement-breakpoint
CREATE INDEX "core_notification_user_state_unread_idx" ON "core_notification_user_state" ("unreadCount");--> statement-breakpoint
CREATE UNIQUE INDEX "core_notifications_group_unique" ON "core_notifications" ("userId","pluginId","type","groupKey","groupBucket");--> statement-breakpoint
CREATE INDEX "core_notifications_inbox_idx" ON "core_notifications" ("userId","lastActivityAt" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "archivedAt" IS NULL;--> statement-breakpoint
CREATE INDEX "core_notifications_unread_idx" ON "core_notifications" ("userId","lastActivityAt" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "archivedAt" IS NULL AND "readSeq" < "activitySeq";--> statement-breakpoint
CREATE INDEX "core_notifications_subject_idx" ON "core_notifications" ("subjectType","subjectId");--> statement-breakpoint
CREATE INDEX "core_notifications_last_activity_idx" ON "core_notifications" ("lastActivityAt");--> statement-breakpoint
CREATE INDEX "core_notifications_latest_event_idx" ON "core_notifications" ("latestEventId");--> statement-breakpoint
CREATE INDEX "core_users_passkey_challenges_expires_at_idx" ON "core_users_passkey_challenges" ("expiresAt");--> statement-breakpoint
CREATE INDEX "core_users_passkey_challenges_user_id_idx" ON "core_users_passkey_challenges" ("userId");--> statement-breakpoint
CREATE INDEX "core_users_passkeys_user_id_idx" ON "core_users_passkeys" ("userId");--> statement-breakpoint
CREATE INDEX "core_users_passkeys_webauthn_user_id_idx" ON "core_users_passkeys" ("webauthnUserId");--> statement-breakpoint
CREATE UNIQUE INDEX "core_payments_open_reference_unique" ON "core_payments" ("pluginId","reference") WHERE status IN ('pending', 'processing');--> statement-breakpoint
CREATE UNIQUE INDEX "core_payments_checkout_unique" ON "core_payments" ("providerId","checkoutId") WHERE "checkoutId" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "core_payments_reference_idx" ON "core_payments" ("pluginId","reference");--> statement-breakpoint
CREATE INDEX "core_payments_user_id_idx" ON "core_payments" ("userId");--> statement-breakpoint
CREATE INDEX "core_payments_open_updated_at_idx" ON "core_payments" ("updatedAt") WHERE status IN ('pending', 'processing');--> statement-breakpoint
CREATE INDEX "core_payments_webhook_events_received_at_idx" ON "core_payments_webhook_events" ("receivedAt");--> statement-breakpoint
CREATE INDEX "core_profile_field_values_field_idx" ON "core_profile_field_values" ("fieldId");--> statement-breakpoint
CREATE INDEX "core_profile_fields_position_idx" ON "core_profile_fields" ("status","position");--> statement-breakpoint
CREATE INDEX "core_push_subscriptions_user_idx" ON "core_push_subscriptions" ("userId");--> statement-breakpoint
CREATE INDEX "core_push_subscriptions_device_idx" ON "core_push_subscriptions" ("deviceId");--> statement-breakpoint
CREATE INDEX "core_queue_status_available_at_idx" ON "core_queue" ("status","availableAt");--> statement-breakpoint
CREATE INDEX "core_queue_created_at_id_idx" ON "core_queue" ("createdAt","id");--> statement-breakpoint
CREATE INDEX "core_queue_completed_at_idx" ON "core_queue" ("completedAt") WHERE "completedAt" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "core_queue_dedupe_active_unique" ON "core_queue" ("pluginId","dedupeKey") WHERE "dedupeKey" IS NOT NULL AND status IN ('pending', 'processing');--> statement-breakpoint
CREATE INDEX "core_reactions_position_idx" ON "core_reactions" ("position","id");--> statement-breakpoint
CREATE INDEX "core_reactions_counts_reaction_idx" ON "core_reactions_counts" ("reactionId");--> statement-breakpoint
CREATE INDEX "core_reactions_entries_user_timeline_idx" ON "core_reactions_entries" ("userId","createdAt","id");--> statement-breakpoint
CREATE INDEX "core_reactions_entries_user_reaction_idx" ON "core_reactions_entries" ("userId","reactionId","createdAt");--> statement-breakpoint
CREATE INDEX "core_reactions_entries_target_idx" ON "core_reactions_entries" ("pluginId","targetType","targetId","reactionId","createdAt");--> statement-breakpoint
CREATE INDEX "core_reactions_entries_author_idx" ON "core_reactions_entries" ("targetAuthorId","reactionId");--> statement-breakpoint
CREATE INDEX "core_reactions_entries_reaction_idx" ON "core_reactions_entries" ("reactionId");--> statement-breakpoint
CREATE INDEX "core_reactions_roles_role_id_idx" ON "core_reactions_roles" ("roleId");--> statement-breakpoint
CREATE INDEX "core_role_promotion_applications_user_idx" ON "core_role_promotion_applications" ("userId");--> statement-breakpoint
CREATE INDEX "core_role_promotion_applications_applied_at_idx" ON "core_role_promotion_applications" ("ruleId","appliedAt");--> statement-breakpoint
CREATE INDEX "core_role_promotion_rules_position_idx" ON "core_role_promotion_rules" ("position","id");--> statement-breakpoint
CREATE INDEX "core_role_promotion_rules_role_idx" ON "core_role_promotion_rules" ("roleId");--> statement-breakpoint
CREATE INDEX "core_roles_updated_at_id_idx" ON "core_roles" ("updatedAt","id");--> statement-breakpoint
CREATE INDEX "core_search_index_search_vector_idx" ON "core_search_index" USING gin ("search_vector");--> statement-breakpoint
CREATE INDEX "core_search_index_title_vector_idx" ON "core_search_index" USING gin (to_tsvector('simple'::regconfig, "title"));--> statement-breakpoint
CREATE INDEX "core_search_index_created_at_idx" ON "core_search_index" ("createdAt");--> statement-breakpoint
CREATE INDEX "core_search_index_author_ids_idx" ON "core_search_index" USING gin ("authorIds");--> statement-breakpoint
CREATE INDEX "core_search_index_tag_ids_idx" ON "core_search_index" USING gin ("tagIds");--> statement-breakpoint
CREATE INDEX "core_search_index_item_type_idx" ON "core_search_index" ("itemType");--> statement-breakpoint
CREATE INDEX "core_search_index_language_code_idx" ON "core_search_index" ("languageCode");--> statement-breakpoint
CREATE INDEX "core_search_index_is_public_idx" ON "core_search_index" ("isPublic");--> statement-breakpoint
CREATE INDEX "core_search_index_image_id_idx" ON "core_search_index" ("imageId");--> statement-breakpoint
CREATE INDEX "core_search_index_container_idx" ON "core_search_index" ("containerType","containerId");--> statement-breakpoint
CREATE INDEX "core_search_index_access_scopes_idx" ON "core_search_index" USING gin ("accessScopes");--> statement-breakpoint
CREATE INDEX "core_search_popularity_log_score_idx" ON "core_search_popularity" ("logScore");--> statement-breakpoint
CREATE INDEX "core_sessions_user_id_idx" ON "core_sessions" ("userId");--> statement-breakpoint
CREATE INDEX "core_sessions_device_id_idx" ON "core_sessions" ("deviceId");--> statement-breakpoint
CREATE INDEX "core_sessions_expires_at_idx" ON "core_sessions" ("expiresAt");--> statement-breakpoint
CREATE INDEX "core_sessions_known_devices_ip_address_idx" ON "core_sessions_known_devices" ("ipAddress");--> statement-breakpoint
CREATE INDEX "core_users_known_devices_last_sign_in_at_idx" ON "core_users_known_devices" ("lastSignInAt");--> statement-breakpoint
CREATE INDEX "core_content_tags_tag_idx" ON "core_content_tags" ("tagId","contentTypeId","itemId");--> statement-breakpoint
CREATE INDEX "core_tag_aliases_tag_idx" ON "core_tag_aliases" ("tagId");--> statement-breakpoint
CREATE UNIQUE INDEX "core_tags_key_unique" ON "core_tags" ("key");--> statement-breakpoint
CREATE UNIQUE INDEX "core_tags_slug_unique" ON "core_tags" ("slug");--> statement-breakpoint
CREATE INDEX "core_tags_status_idx" ON "core_tags" ("status","label");--> statement-breakpoint
CREATE INDEX "core_tags_created_by_pending_idx" ON "core_tags" ("createdBy") WHERE "status" = 'pending';--> statement-breakpoint
CREATE INDEX "core_tags_merged_into_idx" ON "core_tags" ("mergedIntoId") WHERE "mergedIntoId" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "core_user_blocks_blocked_idx" ON "core_user_blocks" ("blockedUserId","level");--> statement-breakpoint
CREATE INDEX "core_user_follows_following_active_idx" ON "core_user_follows" ("followingId","followerId") WHERE "unfollowedAt" IS NULL;--> statement-breakpoint
CREATE INDEX "core_user_follows_follower_active_idx" ON "core_user_follows" ("followerId","followedAt") WHERE "unfollowedAt" IS NULL;--> statement-breakpoint
CREATE INDEX "core_password_attempts_expires_at_idx" ON "core_password_attempts" ("expiresAt");--> statement-breakpoint
CREATE INDEX "core_sso_attempts_expires_at_idx" ON "core_sso_attempts" ("expiresAt");--> statement-breakpoint
CREATE INDEX "core_sso_pending_expires_at_idx" ON "core_sso_pending" ("expiresAt");--> statement-breakpoint
CREATE INDEX "core_users_avatar_id_idx" ON "core_users" ("avatarId");--> statement-breakpoint
CREATE INDEX "core_users_cover_id_idx" ON "core_users" ("coverId");--> statement-breakpoint
CREATE INDEX "core_users_created_at_id_idx" ON "core_users" ("createdAt","id");--> statement-breakpoint
CREATE INDEX "core_users_role_id_idx" ON "core_users" ("roleId");--> statement-breakpoint
CREATE INDEX "core_users_reputation_idx" ON "core_users" ("reputation");--> statement-breakpoint
CREATE INDEX "core_users_email_mailbox_idx" ON "core_users" (replace(split_part(split_part(lower("email"), '@', 1), '+', 1), '.', ''));--> statement-breakpoint
CREATE UNIQUE INDEX "core_users_role_grants_active_role_unique" ON "core_users_role_grants" ("userId","roleId") WHERE "endedAt" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "core_users_role_grants_active_primary_unique" ON "core_users_role_grants" ("userId") WHERE "endedAt" IS NULL AND "slot" = 'primary';--> statement-breakpoint
CREATE INDEX "core_users_role_grants_due_idx" ON "core_users_role_grants" ("expiresAt") WHERE "endedAt" IS NULL;--> statement-breakpoint
CREATE INDEX "core_users_role_grants_user_idx" ON "core_users_role_grants" ("userId","createdAt");--> statement-breakpoint
CREATE INDEX "core_users_role_grants_role_idx" ON "core_users_role_grants" ("roleId");--> statement-breakpoint
CREATE INDEX "core_users_role_grants_created_at_id_idx" ON "core_users_role_grants" ("createdAt","id");--> statement-breakpoint
CREATE INDEX "core_users_secondary_roles_role_id_idx" ON "core_users_secondary_roles" ("roleId");--> statement-breakpoint
CREATE INDEX "core_users_secondary_roles_grant_id_idx" ON "core_users_secondary_roles" ("grantId");--> statement-breakpoint
CREATE INDEX "core_users_sso_user_id_idx" ON "core_users_sso" ("userId");--> statement-breakpoint
CREATE INDEX "core_users_sso_operations_user_provider_idx" ON "core_users_sso_operations" ("userId","providerId");--> statement-breakpoint
CREATE INDEX "core_users_sso_operations_expires_at_idx" ON "core_users_sso_operations" ("expiresAt");--> statement-breakpoint
CREATE INDEX "core_moderation_role_sanctions_role_idx" ON "core_moderation_role_sanctions" ("roleId","revokedAt","endsAt");--> statement-breakpoint
CREATE INDEX "core_moderation_role_sanctions_type_idx" ON "core_moderation_role_sanctions" ("type","revokedAt","endsAt");--> statement-breakpoint
CREATE INDEX "core_moderation_sanctions_user_idx" ON "core_moderation_sanctions" ("userId","revokedAt","endsAt");--> statement-breakpoint
CREATE INDEX "core_moderation_sanctions_type_idx" ON "core_moderation_sanctions" ("type","revokedAt","endsAt");--> statement-breakpoint
CREATE INDEX "core_moderation_sanctions_created_at_id_idx" ON "core_moderation_sanctions" ("createdAt","id");--> statement-breakpoint
CREATE INDEX "core_moderation_warning_reasons_position_idx" ON "core_moderation_warning_reasons" ("position");--> statement-breakpoint
CREATE UNIQUE INDEX "core_moderation_warning_thresholds_enabled_points_idx" ON "core_moderation_warning_thresholds" ("points") WHERE "enabled" = true;--> statement-breakpoint
CREATE INDEX "core_moderation_warnings_user_idx" ON "core_moderation_warnings" ("userId","issuedAt");--> statement-breakpoint
CREATE INDEX "core_moderation_warnings_issued_at_id_idx" ON "core_moderation_warnings" ("issuedAt","id");--> statement-breakpoint
CREATE INDEX "core_moderation_warnings_issued_by_idx" ON "core_moderation_warnings" ("issuedById");--> statement-breakpoint
CREATE INDEX "core_moderation_warnings_reason_idx" ON "core_moderation_warnings" ("reasonId");--> statement-breakpoint
CREATE INDEX "core_moderation_warnings_target_idx" ON "core_moderation_warnings" ("pluginId","targetType","targetId");--> statement-breakpoint
CREATE INDEX "core_moderation_warnings_report_idx" ON "core_moderation_warnings" ("reportId");--> statement-breakpoint
CREATE INDEX "blog_categories_created_at_idx" ON "blog_categories" ("createdAt");--> statement-breakpoint
CREATE INDEX "blog_categories_updated_at_idx" ON "blog_categories" ("updatedAt");--> statement-breakpoint
CREATE INDEX "blog_categories_translations_language_id_idx" ON "blog_categories_translations" ("languageId");--> statement-breakpoint
CREATE UNIQUE INDEX "blog_categories_translations_language_id_friendly_url_key" ON "blog_categories_translations" ("languageId","friendlyUrl");--> statement-breakpoint
CREATE INDEX "blog_comments_article_parent_created_at_idx" ON "blog_comments" ("article","parent","createdAt");--> statement-breakpoint
CREATE UNIQUE INDEX "blog_comments_slug_key" ON "blog_comments" ("slug");--> statement-breakpoint
CREATE INDEX "blog_comments_author_idx" ON "blog_comments" ("author");--> statement-breakpoint
CREATE INDEX "blog_comments_article_idx" ON "blog_comments" ("article");--> statement-breakpoint
CREATE INDEX "blog_comments_parent_idx" ON "blog_comments" ("parent");--> statement-breakpoint
CREATE INDEX "blog_comments_created_at_idx" ON "blog_comments" ("createdAt");--> statement-breakpoint
CREATE INDEX "blog_comments_updated_at_idx" ON "blog_comments" ("updatedAt");--> statement-breakpoint
CREATE INDEX "blog_comments_status_published_at_idx" ON "blog_comments" ("status","publishedAt");--> statement-breakpoint
CREATE INDEX "blog_comments_hidden_by_idx" ON "blog_comments" ("hiddenBy");--> statement-breakpoint
CREATE INDEX "blog_comments_deleted_by_idx" ON "blog_comments" ("deletedBy");--> statement-breakpoint
CREATE INDEX "blog_posts_status_created_at_idx" ON "blog_posts" ("status","createdAt");--> statement-breakpoint
CREATE INDEX "blog_posts_cover_image_idx" ON "blog_posts" ("coverImage");--> statement-breakpoint
CREATE INDEX "blog_posts_created_at_idx" ON "blog_posts" ("createdAt");--> statement-breakpoint
CREATE INDEX "blog_posts_updated_at_idx" ON "blog_posts" ("updatedAt");--> statement-breakpoint
CREATE INDEX "blog_posts_status_published_at_idx" ON "blog_posts" ("status","publishedAt");--> statement-breakpoint
CREATE INDEX "blog_posts_hidden_by_idx" ON "blog_posts" ("hiddenBy");--> statement-breakpoint
CREATE UNIQUE INDEX "blog_posts_author_id_position_key" ON "blog_posts_author_id" ("itemId","position");--> statement-breakpoint
CREATE INDEX "blog_posts_author_id_related_item_id_idx" ON "blog_posts_author_id" ("relatedItemId");--> statement-breakpoint
CREATE UNIQUE INDEX "blog_posts_category_id_position_key" ON "blog_posts_category_id" ("itemId","position");--> statement-breakpoint
CREATE INDEX "blog_posts_category_id_related_item_id_idx" ON "blog_posts_category_id" ("relatedItemId");--> statement-breakpoint
CREATE INDEX "blog_posts_translations_language_id_status_idx" ON "blog_posts_translations" ("languageId","status");--> statement-breakpoint
CREATE UNIQUE INDEX "blog_posts_translations_language_id_friendly_url_key" ON "blog_posts_translations" ("languageId","friendlyUrl");--> statement-breakpoint
CREATE INDEX "forum_comments_topic_parent_created_at_idx" ON "forum_comments" ("topic","parent","createdAt");--> statement-breakpoint
CREATE INDEX "forum_comments_topic_published_at_id_idx" ON "forum_comments" ("topic","publishedAt","id");--> statement-breakpoint
CREATE UNIQUE INDEX "forum_comments_slug_key" ON "forum_comments" ("slug");--> statement-breakpoint
CREATE INDEX "forum_comments_author_idx" ON "forum_comments" ("author");--> statement-breakpoint
CREATE INDEX "forum_comments_topic_idx" ON "forum_comments" ("topic");--> statement-breakpoint
CREATE INDEX "forum_comments_parent_idx" ON "forum_comments" ("parent");--> statement-breakpoint
CREATE INDEX "forum_comments_created_at_idx" ON "forum_comments" ("createdAt");--> statement-breakpoint
CREATE INDEX "forum_comments_updated_at_idx" ON "forum_comments" ("updatedAt");--> statement-breakpoint
CREATE INDEX "forum_comments_status_published_at_idx" ON "forum_comments" ("status","publishedAt");--> statement-breakpoint
CREATE INDEX "forum_comments_hidden_by_idx" ON "forum_comments" ("hiddenBy");--> statement-breakpoint
CREATE INDEX "forum_comments_deleted_by_idx" ON "forum_comments" ("deletedBy");--> statement-breakpoint
CREATE UNIQUE INDEX "forum_comments_file_bindings_shared_key" ON "forum_comments_file_bindings" ("itemId","field","fileId") WHERE "languageId" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "forum_comments_file_bindings_locale_key" ON "forum_comments_file_bindings" ("itemId","languageId","field","fileId") WHERE "languageId" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "forum_comments_file_bindings_item_id_idx" ON "forum_comments_file_bindings" ("itemId");--> statement-breakpoint
CREATE INDEX "forum_comments_file_bindings_file_id_idx" ON "forum_comments_file_bindings" ("fileId");--> statement-breakpoint
CREATE INDEX "forum_poll_ballots_user_id_idx" ON "forum_poll_ballots" ("userId");--> statement-breakpoint
CREATE INDEX "forum_poll_options_poll_id_position_idx" ON "forum_poll_options" ("pollId","position");--> statement-breakpoint
CREATE INDEX "forum_poll_selections_poll_id_option_id_idx" ON "forum_poll_selections" ("pollId","optionId");--> statement-breakpoint
CREATE INDEX "forum_polls_closes_at_idx" ON "forum_polls" ("closesAt") WHERE "closedAt" IS NULL AND "closesAt" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "forum_topic_solutions_comment_id_idx" ON "forum_topic_solutions" ("commentId");--> statement-breakpoint
CREATE INDEX "forum_topics_forum_published_at_idx" ON "forum_topics" ("forum","publishedAt");--> statement-breakpoint
CREATE UNIQUE INDEX "forum_topics_slug_key" ON "forum_topics" ("slug");--> statement-breakpoint
CREATE INDEX "forum_topics_author_idx" ON "forum_topics" ("author");--> statement-breakpoint
CREATE INDEX "forum_topics_created_at_idx" ON "forum_topics" ("createdAt");--> statement-breakpoint
CREATE INDEX "forum_topics_updated_at_idx" ON "forum_topics" ("updatedAt");--> statement-breakpoint
CREATE INDEX "forum_topics_status_published_at_idx" ON "forum_topics" ("status","publishedAt");--> statement-breakpoint
CREATE INDEX "forum_topics_hidden_by_idx" ON "forum_topics" ("hiddenBy");--> statement-breakpoint
CREATE UNIQUE INDEX "forum_topics_file_bindings_shared_key" ON "forum_topics_file_bindings" ("itemId","field","fileId") WHERE "languageId" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "forum_topics_file_bindings_locale_key" ON "forum_topics_file_bindings" ("itemId","languageId","field","fileId") WHERE "languageId" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "forum_topics_file_bindings_item_id_idx" ON "forum_topics_file_bindings" ("itemId");--> statement-breakpoint
CREATE INDEX "forum_topics_file_bindings_file_id_idx" ON "forum_topics_file_bindings" ("fileId");--> statement-breakpoint
ALTER TABLE "core_users_deletions" ADD CONSTRAINT "core_users_deletions_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_users_deletions" ADD CONSTRAINT "core_users_deletions_requestedById_core_users_id_fkey" FOREIGN KEY ("requestedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_user_account_holds" ADD CONSTRAINT "core_user_account_holds_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_user_account_holds" ADD CONSTRAINT "core_user_account_holds_createdById_core_users_id_fkey" FOREIGN KEY ("createdById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_user_account_holds" ADD CONSTRAINT "core_user_account_holds_releasedById_core_users_id_fkey" FOREIGN KEY ("releasedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_admin_permissions" ADD CONSTRAINT "core_admin_permissions_roleId_core_roles_id_fkey" FOREIGN KEY ("roleId") REFERENCES "core_roles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_admin_permissions" ADD CONSTRAINT "core_admin_permissions_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_admin_sessions" ADD CONSTRAINT "core_admin_sessions_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_admin_sessions" ADD CONSTRAINT "core_admin_sessions_sgSpXqMwoK5L_fkey" FOREIGN KEY ("deviceId") REFERENCES "core_sessions_known_devices"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_ai_calls" ADD CONSTRAINT "core_ai_calls_runId_core_ai_runs_id_fkey" FOREIGN KEY ("runId") REFERENCES "core_ai_runs"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_ai_cost_adjustments" ADD CONSTRAINT "core_ai_cost_adjustments_callId_core_ai_calls_id_fkey" FOREIGN KEY ("callId") REFERENCES "core_ai_calls"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_ai_cost_adjustments" ADD CONSTRAINT "core_ai_cost_adjustments_runId_core_ai_runs_id_fkey" FOREIGN KEY ("runId") REFERENCES "core_ai_runs"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_ai_reservations" ADD CONSTRAINT "core_ai_reservations_runId_core_ai_runs_id_fkey" FOREIGN KEY ("runId") REFERENCES "core_ai_runs"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_ai_reservations" ADD CONSTRAINT "core_ai_reservations_FClYpPXZwvsm_fkey" FOREIGN KEY ("budgetPeriodId") REFERENCES "core_ai_budget_periods"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_ai_role_permissions" ADD CONSTRAINT "core_ai_role_permissions_roleId_core_roles_id_fkey" FOREIGN KEY ("roleId") REFERENCES "core_roles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_ai_role_policies" ADD CONSTRAINT "core_ai_role_policies_roleId_core_roles_id_fkey" FOREIGN KEY ("roleId") REFERENCES "core_roles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_ai_runs" ADD CONSTRAINT "core_ai_runs_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_ai_translation_sources" ADD CONSTRAINT "core_ai_translation_sources_updatedById_core_users_id_fkey" FOREIGN KEY ("updatedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_ai_user_overrides" ADD CONSTRAINT "core_ai_user_overrides_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_audit_logs" ADD CONSTRAINT "core_audit_logs_actorId_core_users_id_fkey" FOREIGN KEY ("actorId") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "core_content_access_rule_roles" ADD CONSTRAINT "core_content_access_rule_roles_AM3iX4qZcV8y_fkey" FOREIGN KEY ("ruleId") REFERENCES "core_content_access_rules"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_content_access_rule_roles" ADD CONSTRAINT "core_content_access_rule_roles_roleId_core_roles_id_fkey" FOREIGN KEY ("roleId") REFERENCES "core_roles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_content_activity" ADD CONSTRAINT "core_content_activity_actorId_core_users_id_fkey" FOREIGN KEY ("actorId") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "core_content_containers" ADD CONSTRAINT "core_content_containers_q6QIucJ4HJ7B_fkey" FOREIGN KEY ("parentId") REFERENCES "core_content_containers"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "core_content_documents" ADD CONSTRAINT "core_content_documents_updatedBy_core_users_id_fkey" FOREIGN KEY ("updatedBy") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "core_content_drafts" ADD CONSTRAINT "core_content_drafts_updatedBy_core_users_id_fkey" FOREIGN KEY ("updatedBy") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "core_content_field_locks" ADD CONSTRAINT "core_content_field_locks_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "core_content_follows" ADD CONSTRAINT "core_content_follows_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_content_submissions" ADD CONSTRAINT "core_content_submissions_authorId_core_users_id_fkey" FOREIGN KEY ("authorId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_content_submissions" ADD CONSTRAINT "core_content_submissions_reviewerId_core_users_id_fkey" FOREIGN KEY ("reviewerId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_content_ai_translation_jobs" ADD CONSTRAINT "core_content_ai_translation_jobs_requestedBy_core_users_id_fkey" FOREIGN KEY ("requestedBy") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_content_file_refs" ADD CONSTRAINT "core_content_file_refs_5get6SfhBPHr_fkey" FOREIGN KEY ("revisionId") REFERENCES "core_content_revisions"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "core_content_file_refs" ADD CONSTRAINT "core_content_file_refs_fileId_core_files_id_fkey" FOREIGN KEY ("fileId") REFERENCES "core_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "core_content_revisions" ADD CONSTRAINT "core_content_revisions_actorUserId_core_users_id_fkey" FOREIGN KEY ("actorUserId") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "core_content_schedules" ADD CONSTRAINT "core_content_schedules_createdBy_core_users_id_fkey" FOREIGN KEY ("createdBy") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "core_admin_dashboard" ADD CONSTRAINT "core_admin_dashboard_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_files" ADD CONSTRAINT "core_files_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_files_alt" ADD CONSTRAINT "core_files_alt_fileId_core_files_id_fkey" FOREIGN KEY ("fileId") REFERENCES "core_files"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_files_alt" ADD CONSTRAINT "core_files_alt_languageCode_core_languages_code_fkey" FOREIGN KEY ("languageCode") REFERENCES "core_languages"("code") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_files_alt" ADD CONSTRAINT "core_files_alt_runId_core_ai_runs_id_fkey" FOREIGN KEY ("runId") REFERENCES "core_ai_runs"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_files_alt" ADD CONSTRAINT "core_files_alt_updatedById_core_users_id_fkey" FOREIGN KEY ("updatedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_files_alt_analysis" ADD CONSTRAINT "core_files_alt_analysis_fileId_core_files_id_fkey" FOREIGN KEY ("fileId") REFERENCES "core_files"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_files_alt_analysis" ADD CONSTRAINT "core_files_alt_analysis_runId_core_ai_runs_id_fkey" FOREIGN KEY ("runId") REFERENCES "core_ai_runs"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_files_alt_state" ADD CONSTRAINT "core_files_alt_state_fileId_core_files_id_fkey" FOREIGN KEY ("fileId") REFERENCES "core_files"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_oauth_attempts" ADD CONSTRAINT "core_oauth_attempts_ownerId_core_users_id_fkey" FOREIGN KEY ("ownerId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_users_oauth_grants" ADD CONSTRAINT "core_users_oauth_grants_ownerId_core_users_id_fkey" FOREIGN KEY ("ownerId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_users_oauth_permissions" ADD CONSTRAINT "core_oauth_permission_grant_fkey" FOREIGN KEY ("ownerId","provider") REFERENCES "core_users_oauth_grants"("ownerId","provider") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_languages_words" ADD CONSTRAINT "core_languages_words_languageCode_core_languages_code_fkey" FOREIGN KEY ("languageCode") REFERENCES "core_languages"("code") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_legal_acceptances" ADD CONSTRAINT "core_legal_acceptances_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_legal_acceptances" ADD CONSTRAINT "core_legal_acceptances_versionId_core_legal_versions_id_fkey" FOREIGN KEY ("versionId") REFERENCES "core_legal_versions"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "core_legal_drafts" ADD CONSTRAINT "core_legal_drafts_kind_core_legal_documents_kind_fkey" FOREIGN KEY ("kind") REFERENCES "core_legal_documents"("kind") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_legal_drafts" ADD CONSTRAINT "core_legal_drafts_updatedById_core_users_id_fkey" FOREIGN KEY ("updatedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_legal_email_campaigns" ADD CONSTRAINT "core_legal_email_campaigns_1o4tKeU7ObJc_fkey" FOREIGN KEY ("versionId") REFERENCES "core_legal_versions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_legal_email_deliveries" ADD CONSTRAINT "core_legal_email_deliveries_E01WHT7lxIzR_fkey" FOREIGN KEY ("versionId") REFERENCES "core_legal_versions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_legal_email_deliveries" ADD CONSTRAINT "core_legal_email_deliveries_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_legal_versions" ADD CONSTRAINT "core_legal_versions_kind_core_legal_documents_kind_fkey" FOREIGN KEY ("kind") REFERENCES "core_legal_documents"("kind") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "core_legal_versions" ADD CONSTRAINT "core_legal_versions_publishedById_core_users_id_fkey" FOREIGN KEY ("publishedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_logs" ADD CONSTRAINT "core_logs_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "core_mentions" ADD CONSTRAINT "core_mentions_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_mentions" ADD CONSTRAINT "core_mentions_actorId_core_users_id_fkey" FOREIGN KEY ("actorId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_mentions" ADD CONSTRAINT "core_mentions_eventId_core_notification_events_id_fkey" FOREIGN KEY ("eventId") REFERENCES "core_notification_events"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_mfa_challenges" ADD CONSTRAINT "core_mfa_challenges_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_users_mfa" ADD CONSTRAINT "core_users_mfa_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_users_mfa_recovery_codes" ADD CONSTRAINT "core_users_mfa_recovery_codes_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_moderation_report_events" ADD CONSTRAINT "core_moderation_report_events_4CqHOxfheaUm_fkey" FOREIGN KEY ("reportId") REFERENCES "core_moderation_reports"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_moderation_report_events" ADD CONSTRAINT "core_moderation_report_events_actorId_core_users_id_fkey" FOREIGN KEY ("actorId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_moderation_reports" ADD CONSTRAINT "core_moderation_reports_reporterId_core_users_id_fkey" FOREIGN KEY ("reporterId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_moderation_reports" ADD CONSTRAINT "core_moderation_reports_assigneeId_core_users_id_fkey" FOREIGN KEY ("assigneeId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_moderation_reports" ADD CONSTRAINT "core_moderation_reports_resolvedById_core_users_id_fkey" FOREIGN KEY ("resolvedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_moderators_permissions" ADD CONSTRAINT "core_moderators_permissions_roleId_core_roles_id_fkey" FOREIGN KEY ("roleId") REFERENCES "core_roles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_moderators_permissions" ADD CONSTRAINT "core_moderators_permissions_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_notification_deliveries" ADD CONSTRAINT "core_notification_deliveries_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_notification_deliveries" ADD CONSTRAINT "core_notification_deliveries_vcf37BytIa0M_fkey" FOREIGN KEY ("eventId") REFERENCES "core_notification_events"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_notification_events" ADD CONSTRAINT "core_notification_events_actorId_core_users_id_fkey" FOREIGN KEY ("actorId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_notification_receipts" ADD CONSTRAINT "core_notification_receipts_UQ7ZEs0I6ijx_fkey" FOREIGN KEY ("eventId") REFERENCES "core_notification_events"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_notification_receipts" ADD CONSTRAINT "core_notification_receipts_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_notification_receipts" ADD CONSTRAINT "core_notification_receipts_Vxye2Cs6MgcL_fkey" FOREIGN KEY ("notificationId") REFERENCES "core_notifications"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_notification_user_state" ADD CONSTRAINT "core_notification_user_state_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_notifications" ADD CONSTRAINT "core_notifications_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_notifications" ADD CONSTRAINT "core_notifications_I8QoGbTal5Wt_fkey" FOREIGN KEY ("latestEventId") REFERENCES "core_notification_events"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "core_users_passkey_challenges" ADD CONSTRAINT "core_users_passkey_challenges_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_users_passkeys" ADD CONSTRAINT "core_users_passkeys_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_payments" ADD CONSTRAINT "core_payments_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_payments_webhook_events" ADD CONSTRAINT "core_payments_webhook_events_paymentId_core_payments_id_fkey" FOREIGN KEY ("paymentId") REFERENCES "core_payments"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_profile_field_values" ADD CONSTRAINT "core_profile_field_values_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_profile_field_values" ADD CONSTRAINT "core_profile_field_values_fieldId_core_profile_fields_id_fkey" FOREIGN KEY ("fieldId") REFERENCES "core_profile_fields"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_profile_fields" ADD CONSTRAINT "core_profile_fields_SbBQ3ukYMUu3_fkey" FOREIGN KEY ("categoryId") REFERENCES "core_profile_field_categories"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "core_push_subscriptions" ADD CONSTRAINT "core_push_subscriptions_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_push_subscriptions" ADD CONSTRAINT "core_push_subscriptions_Wnv6caz8aIgB_fkey" FOREIGN KEY ("deviceId") REFERENCES "core_sessions_known_devices"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_reactions" ADD CONSTRAINT "core_reactions_fileId_core_files_id_fkey" FOREIGN KEY ("fileId") REFERENCES "core_files"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "core_reactions" ADD CONSTRAINT "core_reactions_posterFileId_core_files_id_fkey" FOREIGN KEY ("posterFileId") REFERENCES "core_files"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_reactions_counts" ADD CONSTRAINT "core_reactions_counts_reactionId_core_reactions_id_fkey" FOREIGN KEY ("reactionId") REFERENCES "core_reactions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_reactions_entries" ADD CONSTRAINT "core_reactions_entries_reactionId_core_reactions_id_fkey" FOREIGN KEY ("reactionId") REFERENCES "core_reactions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_reactions_entries" ADD CONSTRAINT "core_reactions_entries_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_reactions_entries" ADD CONSTRAINT "core_reactions_entries_targetAuthorId_core_users_id_fkey" FOREIGN KEY ("targetAuthorId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_reactions_roles" ADD CONSTRAINT "core_reactions_roles_reactionId_core_reactions_id_fkey" FOREIGN KEY ("reactionId") REFERENCES "core_reactions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_reactions_roles" ADD CONSTRAINT "core_reactions_roles_roleId_core_roles_id_fkey" FOREIGN KEY ("roleId") REFERENCES "core_roles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_role_promotion_applications" ADD CONSTRAINT "core_role_promotion_applications_DhSWRgJ3FeMp_fkey" FOREIGN KEY ("ruleId") REFERENCES "core_role_promotion_rules"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_role_promotion_applications" ADD CONSTRAINT "core_role_promotion_applications_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_role_promotion_applications" ADD CONSTRAINT "core_role_promotion_applications_SsgTa6VDoVcv_fkey" FOREIGN KEY ("previousRoleId") REFERENCES "core_roles"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_role_promotion_applications" ADD CONSTRAINT "core_role_promotion_applications_9DeCY4AxYbcE_fkey" FOREIGN KEY ("grantId") REFERENCES "core_users_role_grants"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_role_promotion_rules" ADD CONSTRAINT "core_role_promotion_rules_roleId_core_roles_id_fkey" FOREIGN KEY ("roleId") REFERENCES "core_roles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_role_settings" ADD CONSTRAINT "core_role_settings_roleId_core_roles_id_fkey" FOREIGN KEY ("roleId") REFERENCES "core_roles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_search_index" ADD CONSTRAINT "core_search_index_imageId_core_files_id_fkey" FOREIGN KEY ("imageId") REFERENCES "core_files"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_sessions" ADD CONSTRAINT "core_sessions_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_sessions" ADD CONSTRAINT "core_sessions_deviceId_core_sessions_known_devices_id_fkey" FOREIGN KEY ("deviceId") REFERENCES "core_sessions_known_devices"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_users_known_devices" ADD CONSTRAINT "core_users_known_devices_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_site_navigation" ADD CONSTRAINT "core_site_navigation_updatedById_core_users_id_fkey" FOREIGN KEY ("updatedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_site_settings" ADD CONSTRAINT "core_site_settings_logoFileId_core_files_id_fkey" FOREIGN KEY ("logoFileId") REFERENCES "core_files"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "core_site_settings" ADD CONSTRAINT "core_site_settings_logoDarkFileId_core_files_id_fkey" FOREIGN KEY ("logoDarkFileId") REFERENCES "core_files"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "core_site_settings" ADD CONSTRAINT "core_site_settings_faviconFileId_core_files_id_fkey" FOREIGN KEY ("faviconFileId") REFERENCES "core_files"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "core_site_settings" ADD CONSTRAINT "core_site_settings_socialImageFileId_core_files_id_fkey" FOREIGN KEY ("socialImageFileId") REFERENCES "core_files"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "core_site_settings" ADD CONSTRAINT "core_site_settings_appIcon192FileId_core_files_id_fkey" FOREIGN KEY ("appIcon192FileId") REFERENCES "core_files"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "core_site_settings" ADD CONSTRAINT "core_site_settings_appIcon512FileId_core_files_id_fkey" FOREIGN KEY ("appIcon512FileId") REFERENCES "core_files"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "core_site_settings" ADD CONSTRAINT "core_site_settings_updatedById_core_users_id_fkey" FOREIGN KEY ("updatedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_site_status" ADD CONSTRAINT "core_site_status_changedById_core_users_id_fkey" FOREIGN KEY ("changedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_content_tags" ADD CONSTRAINT "core_content_tags_tagId_core_tags_id_fkey" FOREIGN KEY ("tagId") REFERENCES "core_tags"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_tag_aliases" ADD CONSTRAINT "core_tag_aliases_tagId_core_tags_id_fkey" FOREIGN KEY ("tagId") REFERENCES "core_tags"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_tags" ADD CONSTRAINT "core_tags_mergedIntoId_core_tags_id_fkey" FOREIGN KEY ("mergedIntoId") REFERENCES "core_tags"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_tags" ADD CONSTRAINT "core_tags_createdBy_core_users_id_fkey" FOREIGN KEY ("createdBy") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_user_blocks" ADD CONSTRAINT "core_user_blocks_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_user_blocks" ADD CONSTRAINT "core_user_blocks_blockedUserId_core_users_id_fkey" FOREIGN KEY ("blockedUserId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_user_follows" ADD CONSTRAINT "core_user_follows_followerId_core_users_id_fkey" FOREIGN KEY ("followerId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_user_follows" ADD CONSTRAINT "core_user_follows_followingId_core_users_id_fkey" FOREIGN KEY ("followingId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_users" ADD CONSTRAINT "core_users_roleId_core_roles_id_fkey" FOREIGN KEY ("roleId") REFERENCES "core_roles"("id");--> statement-breakpoint
ALTER TABLE "core_users" ADD CONSTRAINT "core_users_language_core_languages_code_fkey" FOREIGN KEY ("language") REFERENCES "core_languages"("code") ON DELETE SET DEFAULT;--> statement-breakpoint
ALTER TABLE "core_users" ADD CONSTRAINT "core_users_avatarId_core_files_id_fkey" FOREIGN KEY ("avatarId") REFERENCES "core_files"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_users" ADD CONSTRAINT "core_users_coverId_core_files_id_fkey" FOREIGN KEY ("coverId") REFERENCES "core_files"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_users_confirm_emails" ADD CONSTRAINT "core_users_confirm_emails_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_users_forgot_password" ADD CONSTRAINT "core_users_forgot_password_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_users_role_grants" ADD CONSTRAINT "core_users_role_grants_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_users_role_grants" ADD CONSTRAINT "core_users_role_grants_roleId_core_roles_id_fkey" FOREIGN KEY ("roleId") REFERENCES "core_roles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_users_role_grants" ADD CONSTRAINT "core_users_role_grants_previousRoleId_core_roles_id_fkey" FOREIGN KEY ("previousRoleId") REFERENCES "core_roles"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_users_role_grants" ADD CONSTRAINT "core_users_role_grants_createdById_core_users_id_fkey" FOREIGN KEY ("createdById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_users_role_grants" ADD CONSTRAINT "core_users_role_grants_endedById_core_users_id_fkey" FOREIGN KEY ("endedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_users_secondary_roles" ADD CONSTRAINT "core_users_secondary_roles_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_users_secondary_roles" ADD CONSTRAINT "core_users_secondary_roles_roleId_core_roles_id_fkey" FOREIGN KEY ("roleId") REFERENCES "core_roles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_users_secondary_roles" ADD CONSTRAINT "core_users_secondary_roles_qYPNHUbJnOVN_fkey" FOREIGN KEY ("grantId") REFERENCES "core_users_role_grants"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_users_sso" ADD CONSTRAINT "core_users_sso_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_users_sso" ADD CONSTRAINT "core_users_sso_avatarFileId_core_files_id_fkey" FOREIGN KEY ("avatarFileId") REFERENCES "core_files"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_users_sso_operations" ADD CONSTRAINT "core_users_sso_operations_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_users_sso_profile_sources" ADD CONSTRAINT "core_users_sso_profile_sources_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_users_sso_profile_sources" ADD CONSTRAINT "core_users_sso_profile_sources_connection_fkey" FOREIGN KEY ("userId","providerId") REFERENCES "core_users_sso"("userId","providerId") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_moderation_role_sanctions" ADD CONSTRAINT "core_moderation_role_sanctions_roleId_core_roles_id_fkey" FOREIGN KEY ("roleId") REFERENCES "core_roles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_moderation_role_sanctions" ADD CONSTRAINT "core_moderation_role_sanctions_createdById_core_users_id_fkey" FOREIGN KEY ("createdById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_moderation_role_sanctions" ADD CONSTRAINT "core_moderation_role_sanctions_revokedById_core_users_id_fkey" FOREIGN KEY ("revokedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_moderation_sanctions" ADD CONSTRAINT "core_moderation_sanctions_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_moderation_sanctions" ADD CONSTRAINT "core_moderation_sanctions_rlFetAHphSkc_fkey" FOREIGN KEY ("warningId") REFERENCES "core_moderation_warnings"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_moderation_sanctions" ADD CONSTRAINT "core_moderation_sanctions_ejX3lH3GN7oz_fkey" FOREIGN KEY ("thresholdId") REFERENCES "core_moderation_warning_thresholds"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_moderation_sanctions" ADD CONSTRAINT "core_moderation_sanctions_createdById_core_users_id_fkey" FOREIGN KEY ("createdById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_moderation_sanctions" ADD CONSTRAINT "core_moderation_sanctions_revokedById_core_users_id_fkey" FOREIGN KEY ("revokedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_moderation_warnings" ADD CONSTRAINT "core_moderation_warnings_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_moderation_warnings" ADD CONSTRAINT "core_moderation_warnings_issuedById_core_users_id_fkey" FOREIGN KEY ("issuedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_moderation_warnings" ADD CONSTRAINT "core_moderation_warnings_J1JvecLI20Z2_fkey" FOREIGN KEY ("reasonId") REFERENCES "core_moderation_warning_reasons"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_moderation_warnings" ADD CONSTRAINT "core_moderation_warnings_0vlCswFpT46n_fkey" FOREIGN KEY ("reportId") REFERENCES "core_moderation_reports"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_moderation_warnings" ADD CONSTRAINT "core_moderation_warnings_revokedById_core_users_id_fkey" FOREIGN KEY ("revokedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "blog_categories_translations" ADD CONSTRAINT "blog_categories_translations_itemId_blog_categories_id_fkey" FOREIGN KEY ("itemId") REFERENCES "blog_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "blog_categories_translations" ADD CONSTRAINT "blog_categories_translations_languageId_core_languages_id_fkey" FOREIGN KEY ("languageId") REFERENCES "core_languages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "blog_comments" ADD CONSTRAINT "blog_comments_hiddenBy_core_users_id_fkey" FOREIGN KEY ("hiddenBy") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "blog_comments" ADD CONSTRAINT "blog_comments_deletedBy_core_users_id_fkey" FOREIGN KEY ("deletedBy") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "blog_comments" ADD CONSTRAINT "blog_comments_author_core_users_id_fkey" FOREIGN KEY ("author") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "blog_comments" ADD CONSTRAINT "blog_comments_article_blog_posts_id_fkey" FOREIGN KEY ("article") REFERENCES "blog_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "blog_comments" ADD CONSTRAINT "blog_comments_parent_blog_comments_id_fkey" FOREIGN KEY ("parent") REFERENCES "blog_comments"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "blog_posts" ADD CONSTRAINT "blog_posts_hiddenBy_core_users_id_fkey" FOREIGN KEY ("hiddenBy") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "blog_posts" ADD CONSTRAINT "blog_posts_coverImage_core_files_id_fkey" FOREIGN KEY ("coverImage") REFERENCES "core_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "blog_posts_author_id" ADD CONSTRAINT "blog_posts_author_id_itemId_blog_posts_id_fkey" FOREIGN KEY ("itemId") REFERENCES "blog_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "blog_posts_author_id" ADD CONSTRAINT "blog_posts_author_id_relatedItemId_core_users_id_fkey" FOREIGN KEY ("relatedItemId") REFERENCES "core_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "blog_posts_category_id" ADD CONSTRAINT "blog_posts_category_id_itemId_blog_posts_id_fkey" FOREIGN KEY ("itemId") REFERENCES "blog_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "blog_posts_category_id" ADD CONSTRAINT "blog_posts_category_id_relatedItemId_blog_categories_id_fkey" FOREIGN KEY ("relatedItemId") REFERENCES "blog_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "blog_posts_translations" ADD CONSTRAINT "blog_posts_translations_itemId_blog_posts_id_fkey" FOREIGN KEY ("itemId") REFERENCES "blog_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "blog_posts_translations" ADD CONSTRAINT "blog_posts_translations_languageId_core_languages_id_fkey" FOREIGN KEY ("languageId") REFERENCES "core_languages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_comments" ADD CONSTRAINT "forum_comments_hiddenBy_core_users_id_fkey" FOREIGN KEY ("hiddenBy") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_comments" ADD CONSTRAINT "forum_comments_deletedBy_core_users_id_fkey" FOREIGN KEY ("deletedBy") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_comments" ADD CONSTRAINT "forum_comments_author_core_users_id_fkey" FOREIGN KEY ("author") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_comments" ADD CONSTRAINT "forum_comments_topic_forum_topics_id_fkey" FOREIGN KEY ("topic") REFERENCES "forum_topics"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_comments" ADD CONSTRAINT "forum_comments_parent_forum_comments_id_fkey" FOREIGN KEY ("parent") REFERENCES "forum_comments"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_comments_attributions" ADD CONSTRAINT "forum_comments_attributions_itemId_forum_comments_id_fkey" FOREIGN KEY ("itemId") REFERENCES "forum_comments"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_comments_file_bindings" ADD CONSTRAINT "forum_comments_file_bindings_itemId_forum_comments_id_fkey" FOREIGN KEY ("itemId") REFERENCES "forum_comments"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_comments_file_bindings" ADD CONSTRAINT "forum_comments_file_bindings_fileId_core_files_id_fkey" FOREIGN KEY ("fileId") REFERENCES "core_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_topic_pins" ADD CONSTRAINT "forum_topic_pins_topicId_forum_topics_id_fkey" FOREIGN KEY ("topicId") REFERENCES "forum_topics"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_topic_pins" ADD CONSTRAINT "forum_topic_pins_pinnedById_core_users_id_fkey" FOREIGN KEY ("pinnedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "forum_poll_ballots" ADD CONSTRAINT "forum_poll_ballots_pollId_forum_polls_id_fkey" FOREIGN KEY ("pollId") REFERENCES "forum_polls"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_poll_ballots" ADD CONSTRAINT "forum_poll_ballots_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_poll_options" ADD CONSTRAINT "forum_poll_options_pollId_forum_polls_id_fkey" FOREIGN KEY ("pollId") REFERENCES "forum_polls"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_poll_selections" ADD CONSTRAINT "forum_poll_selections_ballot_fkey" FOREIGN KEY ("pollId","userId") REFERENCES "forum_poll_ballots"("pollId","userId") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_poll_selections" ADD CONSTRAINT "forum_poll_selections_option_fkey" FOREIGN KEY ("pollId","optionId") REFERENCES "forum_poll_options"("pollId","id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_polls" ADD CONSTRAINT "forum_polls_topicId_forum_topics_id_fkey" FOREIGN KEY ("topicId") REFERENCES "forum_topics"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_polls" ADD CONSTRAINT "forum_polls_closedById_core_users_id_fkey" FOREIGN KEY ("closedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "forum_polls" ADD CONSTRAINT "forum_polls_suppressedById_core_users_id_fkey" FOREIGN KEY ("suppressedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "forum_read_markers" ADD CONSTRAINT "forum_read_markers_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_topic_reads" ADD CONSTRAINT "forum_topic_reads_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_topic_reads" ADD CONSTRAINT "forum_topic_reads_topicId_forum_topics_id_fkey" FOREIGN KEY ("topicId") REFERENCES "forum_topics"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_topic_solutions" ADD CONSTRAINT "forum_topic_solutions_topicId_forum_topics_id_fkey" FOREIGN KEY ("topicId") REFERENCES "forum_topics"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_topic_solutions" ADD CONSTRAINT "forum_topic_solutions_commentId_forum_comments_id_fkey" FOREIGN KEY ("commentId") REFERENCES "forum_comments"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "forum_topic_solutions" ADD CONSTRAINT "forum_topic_solutions_selectedById_core_users_id_fkey" FOREIGN KEY ("selectedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "forum_topics" ADD CONSTRAINT "forum_topics_hiddenBy_core_users_id_fkey" FOREIGN KEY ("hiddenBy") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_topics" ADD CONSTRAINT "forum_topics_closedBy_core_users_id_fkey" FOREIGN KEY ("closedBy") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_topics" ADD CONSTRAINT "forum_topics_author_core_users_id_fkey" FOREIGN KEY ("author") REFERENCES "core_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_topics" ADD CONSTRAINT "forum_topics_forum_core_content_containers_id_fkey" FOREIGN KEY ("forum") REFERENCES "core_content_containers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_topics_attributions" ADD CONSTRAINT "forum_topics_attributions_itemId_forum_topics_id_fkey" FOREIGN KEY ("itemId") REFERENCES "forum_topics"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_topics_file_bindings" ADD CONSTRAINT "forum_topics_file_bindings_itemId_forum_topics_id_fkey" FOREIGN KEY ("itemId") REFERENCES "forum_topics"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_topics_file_bindings" ADD CONSTRAINT "forum_topics_file_bindings_fileId_core_files_id_fkey" FOREIGN KEY ("fileId") REFERENCES "core_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;