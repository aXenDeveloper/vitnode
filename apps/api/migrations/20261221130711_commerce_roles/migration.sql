CREATE TABLE "core_role_contributions" (
	"key" text PRIMARY KEY,
	"grantId" integer NOT NULL,
	"userId" integer NOT NULL,
	"roleId" integer NOT NULL,
	"days" integer NOT NULL,
	"previousEnd" timestamp,
	"startsAt" timestamp NOT NULL,
	"endsAt" timestamp NOT NULL,
	"reversedAt" timestamp
);
--> statement-breakpoint
ALTER TABLE "core_role_contributions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "core_role_contributions_grant_idx" ON "core_role_contributions" ("grantId");