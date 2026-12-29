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
CREATE INDEX "core_user_blocks_blocked_idx" ON "core_user_blocks" ("blockedUserId","level");--> statement-breakpoint
ALTER TABLE "core_user_blocks" ADD CONSTRAINT "core_user_blocks_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_user_blocks" ADD CONSTRAINT "core_user_blocks_blockedUserId_core_users_id_fkey" FOREIGN KEY ("blockedUserId") REFERENCES "core_users"("id") ON DELETE CASCADE;