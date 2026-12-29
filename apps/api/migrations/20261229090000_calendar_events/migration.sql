CREATE TABLE "calendar_events" (
  "id" serial PRIMARY KEY,
  "authorId" integer REFERENCES "core_users"("id") ON DELETE SET NULL,
  "title" text NOT NULL,
  "place" text NOT NULL,
  "detail" text NOT NULL,
  "zone" text NOT NULL,
  "starts" timestamp with time zone NOT NULL,
  "minutes" integer NOT NULL,
  "revision" integer DEFAULT 1 NOT NULL,
  "cancelled" boolean DEFAULT false NOT NULL
);--> statement-breakpoint
ALTER TABLE "calendar_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "calendar_time" ON "calendar_events" ("starts", "id");--> statement-breakpoint
CREATE TABLE "calendar_rsvps" (
  "eventId" integer NOT NULL REFERENCES "calendar_events"("id") ON DELETE CASCADE,
  "userId" integer NOT NULL REFERENCES "core_users"("id") ON DELETE CASCADE,
  PRIMARY KEY ("eventId", "userId")
);--> statement-breakpoint
ALTER TABLE "calendar_rsvps" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "calendar_member" ON "calendar_rsvps" ("userId");
