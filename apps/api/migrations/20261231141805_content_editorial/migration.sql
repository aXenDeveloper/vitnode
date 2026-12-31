CREATE TABLE "core_content_automations" (
	"contentTypeId" varchar(100),
	"itemId" varchar(64),
	"generation" uuid NOT NULL,
	"action" varchar(64) NOT NULL,
	"trigger" varchar(32) NOT NULL,
	"days" integer NOT NULL,
	"dueAt" timestamp,
	"lastRunAt" timestamp,
	"ownerId" integer,
	CONSTRAINT "core_content_automations_pkey" PRIMARY KEY("contentTypeId","itemId")
);
--> statement-breakpoint
ALTER TABLE "core_content_automations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_content_workflows" (
	"contentTypeId" varchar(100),
	"itemId" varchar(64),
	"version" integer,
	"state" varchar(64) NOT NULL,
	"action" varchar(64) NOT NULL,
	"actorId" integer,
	"assigneeId" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_content_workflows_pkey" PRIMARY KEY("contentTypeId","itemId","version")
);
--> statement-breakpoint
ALTER TABLE "core_content_workflows" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core_content_automations" ADD CONSTRAINT "core_content_automations_ownerId_core_users_id_fkey" FOREIGN KEY ("ownerId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_content_workflows" ADD CONSTRAINT "core_content_workflows_actorId_core_users_id_fkey" FOREIGN KEY ("actorId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_content_workflows" ADD CONSTRAINT "core_content_workflows_assigneeId_core_users_id_fkey" FOREIGN KEY ("assigneeId") REFERENCES "core_users"("id") ON DELETE SET NULL;