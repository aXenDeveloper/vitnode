CREATE TABLE "core_moderation_role_sanctions" (
	"id" serial PRIMARY KEY,
	"roleId" integer NOT NULL,
	"type" varchar(32) NOT NULL,
	"startsAt" timestamp DEFAULT now() NOT NULL,
	"endsAt" timestamp,
	"reason" varchar(1000),
	"idempotencyKey" varchar(64),
	"createdById" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"revokedAt" timestamp,
	"revokedById" integer,
	"revokeReason" varchar(2000),
	CONSTRAINT "core_moderation_role_sanctions_idempotency_key" UNIQUE("createdById","idempotencyKey")
);
--> statement-breakpoint
ALTER TABLE "core_moderation_role_sanctions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core_content_submissions" ADD COLUMN "requirement" varchar(32);--> statement-breakpoint
ALTER TABLE "core_moderation_sanctions" ADD COLUMN "reason" varchar(1000);--> statement-breakpoint
ALTER TABLE "core_moderation_sanctions" ADD COLUMN "idempotencyKey" varchar(64);--> statement-breakpoint
ALTER TABLE "forum_polls" ADD COLUMN "proposalRequirement" varchar(32);--> statement-breakpoint
ALTER TABLE "core_moderation_sanctions" ADD CONSTRAINT "core_moderation_sanctions_idempotency_key" UNIQUE("createdById","idempotencyKey");--> statement-breakpoint
CREATE INDEX "core_moderation_role_sanctions_role_idx" ON "core_moderation_role_sanctions" ("roleId","revokedAt","endsAt");--> statement-breakpoint
CREATE INDEX "core_moderation_role_sanctions_type_idx" ON "core_moderation_role_sanctions" ("type","revokedAt","endsAt");--> statement-breakpoint
CREATE INDEX "core_moderation_sanctions_type_idx" ON "core_moderation_sanctions" ("type","revokedAt","endsAt");--> statement-breakpoint
ALTER TABLE "core_moderation_role_sanctions" ADD CONSTRAINT "core_moderation_role_sanctions_roleId_core_roles_id_fkey" FOREIGN KEY ("roleId") REFERENCES "core_roles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_moderation_role_sanctions" ADD CONSTRAINT "core_moderation_role_sanctions_createdById_core_users_id_fkey" FOREIGN KEY ("createdById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_moderation_role_sanctions" ADD CONSTRAINT "core_moderation_role_sanctions_revokedById_core_users_id_fkey" FOREIGN KEY ("revokedById") REFERENCES "core_users"("id") ON DELETE SET NULL;