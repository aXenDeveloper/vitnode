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
ALTER TABLE "core_users_secondary_roles" ADD COLUMN "grantId" integer;--> statement-breakpoint
CREATE INDEX "core_role_promotion_applications_user_idx" ON "core_role_promotion_applications" ("userId");--> statement-breakpoint
CREATE INDEX "core_role_promotion_applications_applied_at_idx" ON "core_role_promotion_applications" ("ruleId","appliedAt");--> statement-breakpoint
CREATE INDEX "core_role_promotion_rules_position_idx" ON "core_role_promotion_rules" ("position","id");--> statement-breakpoint
CREATE INDEX "core_role_promotion_rules_role_idx" ON "core_role_promotion_rules" ("roleId");--> statement-breakpoint
CREATE UNIQUE INDEX "core_users_role_grants_active_role_unique" ON "core_users_role_grants" ("userId","roleId") WHERE "endedAt" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "core_users_role_grants_active_primary_unique" ON "core_users_role_grants" ("userId") WHERE "endedAt" IS NULL AND "slot" = 'primary';--> statement-breakpoint
CREATE INDEX "core_users_role_grants_due_idx" ON "core_users_role_grants" ("expiresAt") WHERE "endedAt" IS NULL;--> statement-breakpoint
CREATE INDEX "core_users_role_grants_user_idx" ON "core_users_role_grants" ("userId","createdAt");--> statement-breakpoint
CREATE INDEX "core_users_role_grants_role_idx" ON "core_users_role_grants" ("roleId");--> statement-breakpoint
CREATE INDEX "core_users_role_grants_created_at_id_idx" ON "core_users_role_grants" ("createdAt","id");--> statement-breakpoint
CREATE INDEX "core_users_secondary_roles_grant_id_idx" ON "core_users_secondary_roles" ("grantId");--> statement-breakpoint
ALTER TABLE "core_role_promotion_applications" ADD CONSTRAINT "core_role_promotion_applications_DhSWRgJ3FeMp_fkey" FOREIGN KEY ("ruleId") REFERENCES "core_role_promotion_rules"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_role_promotion_applications" ADD CONSTRAINT "core_role_promotion_applications_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_role_promotion_applications" ADD CONSTRAINT "core_role_promotion_applications_SsgTa6VDoVcv_fkey" FOREIGN KEY ("previousRoleId") REFERENCES "core_roles"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_role_promotion_applications" ADD CONSTRAINT "core_role_promotion_applications_9DeCY4AxYbcE_fkey" FOREIGN KEY ("grantId") REFERENCES "core_users_role_grants"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_role_promotion_rules" ADD CONSTRAINT "core_role_promotion_rules_roleId_core_roles_id_fkey" FOREIGN KEY ("roleId") REFERENCES "core_roles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_users_role_grants" ADD CONSTRAINT "core_users_role_grants_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_users_role_grants" ADD CONSTRAINT "core_users_role_grants_roleId_core_roles_id_fkey" FOREIGN KEY ("roleId") REFERENCES "core_roles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_users_role_grants" ADD CONSTRAINT "core_users_role_grants_previousRoleId_core_roles_id_fkey" FOREIGN KEY ("previousRoleId") REFERENCES "core_roles"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_users_role_grants" ADD CONSTRAINT "core_users_role_grants_createdById_core_users_id_fkey" FOREIGN KEY ("createdById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_users_role_grants" ADD CONSTRAINT "core_users_role_grants_endedById_core_users_id_fkey" FOREIGN KEY ("endedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_users_secondary_roles" ADD CONSTRAINT "core_users_secondary_roles_qYPNHUbJnOVN_fkey" FOREIGN KEY ("grantId") REFERENCES "core_users_role_grants"("id") ON DELETE SET NULL;