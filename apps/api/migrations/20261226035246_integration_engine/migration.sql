CREATE TABLE "core_oauth_attempts" (
	"kind" varchar(4) NOT NULL,
	"plugin" varchar(255) NOT NULL,
	"provider" varchar(255) NOT NULL,
	"permission" varchar(255) NOT NULL,
	"fingerprint" varchar(64) NOT NULL,
	"stateHash" varchar(64) PRIMARY KEY,
	"sessionHash" varchar(64) NOT NULL,
	"actorId" integer NOT NULL,
	"ownerId" integer NOT NULL,
	"codeVerifier" text NOT NULL,
	"expiresAt" timestamp NOT NULL,
	"claimed" boolean DEFAULT false NOT NULL,
	CONSTRAINT "core_oauth_attempt_owner" CHECK ("ownerId" = CASE WHEN "kind" = 'site' THEN 0 ELSE "actorId" END)
);
--> statement-breakpoint
ALTER TABLE "core_oauth_attempts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_oauth_logs" (
	"id" bigserial PRIMARY KEY,
	"action" varchar(32) NOT NULL,
	"actorId" integer,
	"kind" varchar(4) NOT NULL,
	"provider" varchar(255) NOT NULL,
	"plugin" varchar(255),
	"permission" varchar(255),
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_oauth_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_oauth_policies" (
	"kind" varchar(4),
	"plugin" varchar(255),
	"provider" varchar(255),
	"permission" varchar(255),
	"fingerprint" varchar(64) NOT NULL,
	CONSTRAINT "core_oauth_policies_pkey" PRIMARY KEY("plugin","provider","permission","kind")
);
--> statement-breakpoint
ALTER TABLE "core_oauth_policies" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_users_oauth_grants" (
	"ownerId" integer,
	"userId" integer,
	"provider" varchar(255),
	"accountId" varchar(255) NOT NULL,
	"scopes" text[] NOT NULL,
	"expiresAt" timestamp,
	"sealedTokens" text NOT NULL,
	"hasRefresh" boolean DEFAULT false NOT NULL,
	CONSTRAINT "core_users_oauth_grants_pkey" PRIMARY KEY("ownerId","provider"),
	CONSTRAINT "core_oauth_grant_owner" CHECK ("ownerId" = coalesce("userId", 0) AND ("userId" IS NULL OR "userId" > 0))
);
--> statement-breakpoint
ALTER TABLE "core_users_oauth_grants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_users_oauth_permissions" (
	"kind" varchar(4) NOT NULL,
	"plugin" varchar(255),
	"provider" varchar(255),
	"permission" varchar(255),
	"fingerprint" varchar(64) NOT NULL,
	"ownerId" integer,
	CONSTRAINT "core_users_oauth_permissions_pkey" PRIMARY KEY("ownerId","provider","plugin","permission"),
	CONSTRAINT "core_oauth_permission_owner" CHECK (("ownerId" = 0) = ("kind" = 'site'))
);
--> statement-breakpoint
ALTER TABLE "core_users_oauth_permissions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "core_oauth_attempts_expires_idx" ON "core_oauth_attempts" ("expiresAt");--> statement-breakpoint
CREATE INDEX "core_oauth_attempts_owner_idx" ON "core_oauth_attempts" ("ownerId","provider");--> statement-breakpoint
CREATE INDEX "core_oauth_logs_created_idx" ON "core_oauth_logs" ("createdAt","id");--> statement-breakpoint
CREATE INDEX "core_oauth_grant_user_idx" ON "core_users_oauth_grants" ("userId");--> statement-breakpoint
CREATE INDEX "core_oauth_grant_provider_idx" ON "core_users_oauth_grants" ("provider","accountId");--> statement-breakpoint
CREATE INDEX "core_oauth_permission_plugin_idx" ON "core_users_oauth_permissions" ("plugin","provider","permission","kind");--> statement-breakpoint
ALTER TABLE "core_oauth_attempts" ADD CONSTRAINT "core_oauth_attempts_actorId_core_users_id_fkey" FOREIGN KEY ("actorId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_oauth_logs" ADD CONSTRAINT "core_oauth_logs_actorId_core_users_id_fkey" FOREIGN KEY ("actorId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_users_oauth_grants" ADD CONSTRAINT "core_users_oauth_grants_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_users_oauth_permissions" ADD CONSTRAINT "core_oauth_permission_grant_fkey" FOREIGN KEY ("ownerId","provider") REFERENCES "core_users_oauth_grants"("ownerId","provider") ON DELETE CASCADE;