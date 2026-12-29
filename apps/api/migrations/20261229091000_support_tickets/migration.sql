CREATE TABLE "support_tickets" (
  "id" serial PRIMARY KEY,
  "ownerId" integer NOT NULL REFERENCES "core_users"("id") ON DELETE CASCADE,
  "assigneeId" integer REFERENCES "core_users"("id") ON DELETE SET NULL,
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
ALTER TABLE "support_tickets" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE INDEX "support_owner_recent" ON "support_tickets" ("ownerId", "updatedAt");
--> statement-breakpoint
CREATE INDEX "support_recent" ON "support_tickets" ("updatedAt");
--> statement-breakpoint
CREATE TABLE "support_messages" (
  "id" serial PRIMARY KEY,
  "ticketId" integer NOT NULL REFERENCES "support_tickets"("id") ON DELETE CASCADE,
  "authorId" integer REFERENCES "core_users"("id") ON DELETE SET NULL,
  "internal" boolean DEFAULT false NOT NULL,
  "staff" boolean DEFAULT false NOT NULL,
  "body" text NOT NULL,
  "createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "support_messages" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE INDEX "support_messages_by_ticket" ON "support_messages" ("ticketId", "id");
