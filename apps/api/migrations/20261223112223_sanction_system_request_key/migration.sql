ALTER TABLE "core_moderation_role_sanctions" ADD COLUMN "systemRequestKey" varchar(255);--> statement-breakpoint
ALTER TABLE "core_moderation_sanctions" ADD COLUMN "systemRequestKey" varchar(255);--> statement-breakpoint
ALTER TABLE "core_moderation_role_sanctions" ADD CONSTRAINT "core_moderation_role_sanctions_systemRequestKey_key" UNIQUE("systemRequestKey");--> statement-breakpoint
ALTER TABLE "core_moderation_sanctions" ADD CONSTRAINT "core_moderation_sanctions_systemRequestKey_key" UNIQUE("systemRequestKey");