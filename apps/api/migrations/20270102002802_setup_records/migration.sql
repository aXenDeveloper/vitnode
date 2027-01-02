CREATE TABLE "core_setup_records" (
	"key" varchar(64) PRIMARY KEY,
	"targetId" integer NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_setup_records" ENABLE ROW LEVEL SECURITY;