CREATE TABLE "support_messages" (
	"id" serial PRIMARY KEY,
	"ticketId" integer NOT NULL,
	"authorId" integer,
	"internal" boolean DEFAULT false NOT NULL,
	"staff" boolean DEFAULT false NOT NULL,
	"body" text NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "support_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "support_tickets" (
	"id" serial PRIMARY KEY,
	"ownerId" integer NOT NULL,
	"assigneeId" integer,
	"subject" varchar(160) NOT NULL,
	"department" varchar NOT NULL,
	"status" varchar DEFAULT 'new' NOT NULL,
	"priority" varchar DEFAULT 'normal' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"firstReplyAt" timestamp
);
--> statement-breakpoint
ALTER TABLE "support_tickets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "support_messages_by_ticket" ON "support_messages" ("ticketId","id");--> statement-breakpoint
CREATE INDEX "support_owner_recent" ON "support_tickets" ("ownerId","updatedAt");--> statement-breakpoint
CREATE INDEX "support_recent" ON "support_tickets" ("updatedAt");--> statement-breakpoint
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_ticketId_support_tickets_id_fkey" FOREIGN KEY ("ticketId") REFERENCES "support_tickets"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_authorId_core_users_id_fkey" FOREIGN KEY ("authorId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_ownerId_core_users_id_fkey" FOREIGN KEY ("ownerId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_assigneeId_core_users_id_fkey" FOREIGN KEY ("assigneeId") REFERENCES "core_users"("id") ON DELETE SET NULL;