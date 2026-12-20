CREATE TABLE "forum_poll_ballots" (
	"pollId" integer,
	"userId" integer,
	"revision" integer DEFAULT 1 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "forum_poll_ballots_pkey" PRIMARY KEY("pollId","userId")
);
--> statement-breakpoint
ALTER TABLE "forum_poll_ballots" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forum_poll_options" (
	"id" serial PRIMARY KEY,
	"pollId" integer NOT NULL,
	"position" smallint NOT NULL,
	"label" varchar(100) NOT NULL,
	CONSTRAINT "forum_poll_options_poll_id_id_key" UNIQUE("pollId","id")
);
--> statement-breakpoint
ALTER TABLE "forum_poll_options" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forum_poll_role_permissions" (
	"roleId" integer PRIMARY KEY,
	"canCreate" boolean DEFAULT false NOT NULL,
	"canVote" boolean DEFAULT false NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "forum_poll_role_permissions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forum_poll_selections" (
	"pollId" integer,
	"userId" integer,
	"optionId" integer,
	CONSTRAINT "forum_poll_selections_pkey" PRIMARY KEY("pollId","userId","optionId")
);
--> statement-breakpoint
ALTER TABLE "forum_poll_selections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forum_polls" (
	"id" serial PRIMARY KEY,
	"topicId" integer NOT NULL UNIQUE,
	"question" varchar(200) NOT NULL,
	"mode" varchar(16) NOT NULL,
	"maxChoices" smallint DEFAULT 1 NOT NULL,
	"allowVoteChange" boolean DEFAULT false NOT NULL,
	"results" varchar(16) DEFAULT 'after_vote' NOT NULL,
	"closesAt" timestamp,
	"closedAt" timestamp,
	"closedById" integer,
	"suppressedAt" timestamp,
	"suppressedById" integer,
	"heldAt" timestamp,
	"proposed" jsonb,
	"proposedAt" timestamp,
	"version" integer DEFAULT 1 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "forum_polls_mode_check" CHECK ("mode" IN ('single', 'multiple')),
	CONSTRAINT "forum_polls_results_check" CHECK ("results" IN ('always', 'after_vote', 'after_close')),
	CONSTRAINT "forum_polls_max_choices_check" CHECK ("maxChoices" BETWEEN 1 AND 10)
);
--> statement-breakpoint
ALTER TABLE "forum_polls" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "forum_poll_ballots_user_id_idx" ON "forum_poll_ballots" ("userId");--> statement-breakpoint
CREATE INDEX "forum_poll_options_poll_id_position_idx" ON "forum_poll_options" ("pollId","position");--> statement-breakpoint
CREATE INDEX "forum_poll_selections_poll_id_option_id_idx" ON "forum_poll_selections" ("pollId","optionId");--> statement-breakpoint
CREATE INDEX "forum_polls_closes_at_idx" ON "forum_polls" ("closesAt") WHERE "closedAt" IS NULL AND "closesAt" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "forum_poll_ballots" ADD CONSTRAINT "forum_poll_ballots_pollId_forum_polls_id_fkey" FOREIGN KEY ("pollId") REFERENCES "forum_polls"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_poll_ballots" ADD CONSTRAINT "forum_poll_ballots_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_poll_options" ADD CONSTRAINT "forum_poll_options_pollId_forum_polls_id_fkey" FOREIGN KEY ("pollId") REFERENCES "forum_polls"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_poll_role_permissions" ADD CONSTRAINT "forum_poll_role_permissions_roleId_core_roles_id_fkey" FOREIGN KEY ("roleId") REFERENCES "core_roles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_poll_selections" ADD CONSTRAINT "forum_poll_selections_ballot_fkey" FOREIGN KEY ("pollId","userId") REFERENCES "forum_poll_ballots"("pollId","userId") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_poll_selections" ADD CONSTRAINT "forum_poll_selections_option_fkey" FOREIGN KEY ("pollId","optionId") REFERENCES "forum_poll_options"("pollId","id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_polls" ADD CONSTRAINT "forum_polls_topicId_forum_topics_id_fkey" FOREIGN KEY ("topicId") REFERENCES "forum_topics"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_polls" ADD CONSTRAINT "forum_polls_closedById_core_users_id_fkey" FOREIGN KEY ("closedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "forum_polls" ADD CONSTRAINT "forum_polls_suppressedById_core_users_id_fkey" FOREIGN KEY ("suppressedById") REFERENCES "core_users"("id") ON DELETE SET NULL;