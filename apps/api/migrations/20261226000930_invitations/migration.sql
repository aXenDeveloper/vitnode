CREATE TABLE "invitation_claims" (
	"inviteId" integer,
	"userId" integer,
	"acceptedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "invitation_claims_pkey" PRIMARY KEY("inviteId","userId")
);
--> statement-breakpoint
ALTER TABLE "invitation_claims" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invitation_links" (
	"id" serial PRIMARY KEY,
	"tokenHash" varchar(64) NOT NULL UNIQUE,
	"emailHash" varchar(64),
	"roleId" integer,
	"maxUses" integer NOT NULL,
	"uses" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"expiresAt" timestamp NOT NULL,
	"revokedAt" timestamp
);
--> statement-breakpoint
ALTER TABLE "invitation_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "invitation_claims_user_idx" ON "invitation_claims" ("userId");--> statement-breakpoint
ALTER TABLE "invitation_claims" ADD CONSTRAINT "invitation_claims_inviteId_invitation_links_id_fkey" FOREIGN KEY ("inviteId") REFERENCES "invitation_links"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "invitation_claims" ADD CONSTRAINT "invitation_claims_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;