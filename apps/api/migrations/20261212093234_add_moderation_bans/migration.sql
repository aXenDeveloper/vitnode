CREATE TABLE "core_moderation_bans" (
	"id" serial PRIMARY KEY,
	"kind" varchar(16) NOT NULL,
	"value" varchar(320) NOT NULL,
	"scope" varchar(16) NOT NULL,
	"reason" text,
	"sanctionId" integer,
	"hits" integer DEFAULT 0 NOT NULL,
	"lastHitAt" timestamp,
	"expiresAt" timestamp,
	"createdById" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_moderation_bans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core_moderation_sanctions" ADD COLUMN "message" jsonb;--> statement-breakpoint
ALTER TABLE "core_moderation_sanctions" ADD COLUMN "staffNote" jsonb;--> statement-breakpoint
CREATE UNIQUE INDEX "core_moderation_bans_kind_value_idx" ON "core_moderation_bans" ("kind","value");--> statement-breakpoint
CREATE INDEX "core_moderation_bans_created_at_id_idx" ON "core_moderation_bans" ("createdAt","id");--> statement-breakpoint
CREATE INDEX "core_moderation_bans_sanction_idx" ON "core_moderation_bans" ("sanctionId");--> statement-breakpoint
ALTER TABLE "core_moderation_bans" ADD CONSTRAINT "core_moderation_bans_SoJpCTr5yXcA_fkey" FOREIGN KEY ("sanctionId") REFERENCES "core_moderation_sanctions"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_moderation_bans" ADD CONSTRAINT "core_moderation_bans_createdById_core_users_id_fkey" FOREIGN KEY ("createdById") REFERENCES "core_users"("id") ON DELETE SET NULL;