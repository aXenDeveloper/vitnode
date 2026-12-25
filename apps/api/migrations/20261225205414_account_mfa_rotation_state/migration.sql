-- Moves what `core_users_mfa_imports` says to the account itself. Nothing may
-- write to the old table between the copy and the check.
LOCK TABLE "core_users_mfa_imports" IN ACCESS EXCLUSIVE MODE;--> statement-breakpoint
ALTER TABLE "core_users" ADD COLUMN "mfaRotationState" varchar(16);--> statement-breakpoint
-- A rotation gave the new authenticator `enabledAt` = `rotatedAt`. Any other
-- value means that it was removed afterwards, which counts as a reset.
UPDATE "core_users" AS u SET "mfaRotationState" = CASE
	WHEN i."resetAt" IS NOT NULL THEN 'reset'
	WHEN i."rotatedAt" IS NULL THEN 'required'
	WHEN EXISTS (
		SELECT 1 FROM "core_users_mfa" m
		WHERE m."userId" = i."userId" AND m."enabledAt" = i."rotatedAt"
	) THEN 'completed'
	ELSE 'reset'
END
FROM "core_users_mfa_imports" i WHERE i."userId" = u."id";--> statement-breakpoint
ALTER TABLE "core_users" ADD CONSTRAINT "core_users_mfa_rotation_state_check" CHECK ("mfaRotationState" IN ('required', 'completed', 'reset'));--> statement-breakpoint
-- Every record must have arrived, or the migration rolls back. The old table is
-- dropped only when it is empty. With records it stays, unused, until somebody
-- has compared the two and removes it by hand.
DO $$
BEGIN
	IF EXISTS (
		SELECT 1 FROM "core_users_mfa_imports" i
		JOIN "core_users" u ON u."id" = i."userId"
		WHERE u."mfaRotationState" IS NULL
	) OR (SELECT count(*) FROM "core_users_mfa_imports")
		<> (SELECT count(*) FROM "core_users" WHERE "mfaRotationState" IS NOT NULL)
	THEN
		RAISE EXCEPTION 'core_users_mfa_imports was not copied completely';
	END IF;
	IF NOT EXISTS (SELECT 1 FROM "core_users_mfa_imports") THEN
		DROP TABLE "core_users_mfa_imports";
	END IF;
END $$;
