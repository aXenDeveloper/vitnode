CREATE TABLE "core_content_views" (
	"contentTypeId" varchar(100),
	"itemId" varchar(64),
	"count" bigint DEFAULT 0 NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_content_views_pkey" PRIMARY KEY("contentTypeId","itemId")
);
--> statement-breakpoint
ALTER TABLE "core_content_views" ENABLE ROW LEVEL SECURITY;