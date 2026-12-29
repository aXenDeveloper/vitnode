DELETE FROM "core_oauth_attempts";--> statement-breakpoint
DELETE FROM "core_users_oauth_grants" WHERE "ownerId" = 0;--> statement-breakpoint
ALTER TABLE "core_oauth_attempts" DROP CONSTRAINT "core_oauth_attempts_actorId_core_users_id_fkey";--> statement-breakpoint
ALTER TABLE "core_users_oauth_grants" DROP CONSTRAINT "core_users_oauth_grants_userId_core_users_id_fkey";--> statement-breakpoint
DROP TABLE "core_oauth_logs";--> statement-breakpoint
DROP TABLE "core_oauth_policies";--> statement-breakpoint
ALTER TABLE "core_oauth_attempts" DROP CONSTRAINT "core_oauth_attempt_owner";--> statement-breakpoint
ALTER TABLE "core_users_oauth_grants" DROP CONSTRAINT "core_oauth_grant_owner";--> statement-breakpoint
ALTER TABLE "core_users_oauth_permissions" DROP CONSTRAINT "core_oauth_permission_owner";--> statement-breakpoint
DROP INDEX "core_oauth_grant_user_idx";--> statement-breakpoint
ALTER TABLE "core_oauth_attempts" DROP COLUMN "kind";--> statement-breakpoint
ALTER TABLE "core_oauth_attempts" DROP COLUMN "plugin";--> statement-breakpoint
ALTER TABLE "core_oauth_attempts" DROP COLUMN "permission";--> statement-breakpoint
ALTER TABLE "core_oauth_attempts" DROP COLUMN "fingerprint";--> statement-breakpoint
ALTER TABLE "core_oauth_attempts" DROP COLUMN "actorId";--> statement-breakpoint
ALTER TABLE "core_users_oauth_grants" DROP COLUMN "userId";--> statement-breakpoint
ALTER TABLE "core_users_oauth_permissions" DROP COLUMN "kind";--> statement-breakpoint
CREATE INDEX "core_oauth_permission_plugin_idx" ON "core_users_oauth_permissions" ("plugin","provider","permission");--> statement-breakpoint
ALTER TABLE "core_oauth_attempts" ADD CONSTRAINT "core_oauth_attempts_ownerId_core_users_id_fkey" FOREIGN KEY ("ownerId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_users_oauth_grants" ADD CONSTRAINT "core_users_oauth_grants_ownerId_core_users_id_fkey" FOREIGN KEY ("ownerId") REFERENCES "core_users"("id") ON DELETE CASCADE;