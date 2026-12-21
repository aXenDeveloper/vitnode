CREATE TABLE "commerce_store" (
	"id" integer PRIMARY KEY,
	"seller" text DEFAULT 'owner' NOT NULL,
	"channel" text DEFAULT 'direct' NOT NULL,
	"name" text NOT NULL,
	"currency" text NOT NULL,
	"timezone" text NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "commerce_store" ENABLE ROW LEVEL SECURITY;