CREATE TABLE "calendar_events" (
	"id" serial PRIMARY KEY,
	"authorId" integer,
	"title" text NOT NULL,
	"place" text NOT NULL,
	"detail" text NOT NULL,
	"zone" text NOT NULL,
	"starts" timestamp with time zone NOT NULL,
	"minutes" integer NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"cancelled" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "calendar_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "calendar_rsvps" (
	"eventId" integer,
	"userId" integer,
	CONSTRAINT "calendar_rsvps_pkey" PRIMARY KEY("eventId","userId")
);
--> statement-breakpoint
ALTER TABLE "calendar_rsvps" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "calendar_time" ON "calendar_events" ("starts","id");--> statement-breakpoint
CREATE INDEX "calendar_member" ON "calendar_rsvps" ("userId");--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_authorId_core_users_id_fkey" FOREIGN KEY ("authorId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "calendar_rsvps" ADD CONSTRAINT "calendar_rsvps_eventId_calendar_events_id_fkey" FOREIGN KEY ("eventId") REFERENCES "calendar_events"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "calendar_rsvps" ADD CONSTRAINT "calendar_rsvps_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;