CREATE TABLE "core_analytics_active_days" (
	"day" date PRIMARY KEY,
	"active1" integer NOT NULL,
	"active7" integer NOT NULL,
	"active30" integer NOT NULL,
	"computedAt" timestamp DEFAULT now() NOT NULL,
	"dirtyAt" timestamp
);
--> statement-breakpoint
ALTER TABLE "core_analytics_active_days" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_analytics_content_views" (
	"contentTypeId" varchar(100),
	"itemId" varchar(64),
	"day" date,
	"count" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "core_analytics_content_views_pkey" PRIMARY KEY("contentTypeId","itemId","day")
);
--> statement-breakpoint
ALTER TABLE "core_analytics_content_views" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_analytics_coverage" (
	"id" serial PRIMARY KEY,
	"series" varchar(32) NOT NULL,
	"owner" varchar(64) DEFAULT 'collector' NOT NULL,
	"startsOn" date NOT NULL,
	"endsOn" date
);
--> statement-breakpoint
ALTER TABLE "core_analytics_coverage" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_analytics_member_days" (
	"userId" integer,
	"day" date,
	CONSTRAINT "core_analytics_member_days_pkey" PRIMARY KEY("userId","day")
);
--> statement-breakpoint
ALTER TABLE "core_analytics_member_days" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_analytics_state" (
	"id" integer PRIMARY KEY DEFAULT 1,
	"refreshedAt" timestamp,
	"failedAt" timestamp,
	"error" varchar(500),
	"keptFrom" date
);
--> statement-breakpoint
ALTER TABLE "core_analytics_state" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "core_analytics_content_views_day_idx" ON "core_analytics_content_views" ("day","contentTypeId");--> statement-breakpoint
CREATE INDEX "core_analytics_coverage_series_idx" ON "core_analytics_coverage" ("series","startsOn");--> statement-breakpoint
CREATE INDEX "core_analytics_member_days_day_idx" ON "core_analytics_member_days" ("day","userId");--> statement-breakpoint
CREATE INDEX "core_moderation_report_events_type_idx" ON "core_moderation_report_events" ("type","createdAt");--> statement-breakpoint
ALTER TABLE "core_analytics_member_days" ADD CONSTRAINT "core_analytics_member_days_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;