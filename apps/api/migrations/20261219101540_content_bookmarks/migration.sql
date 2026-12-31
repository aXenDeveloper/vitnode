CREATE TABLE "core_content_bookmarks" (
	"userId" integer,
	"contentTypeId" varchar(100),
	"itemId" varchar(64),
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_content_bookmarks_pkey" PRIMARY KEY("userId","contentTypeId","itemId")
);
--> statement-breakpoint
ALTER TABLE "core_content_bookmarks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "core_content_bookmarks_member_idx" ON "core_content_bookmarks" ("userId","createdAt","contentTypeId","itemId");--> statement-breakpoint
CREATE INDEX "core_content_bookmarks_target_idx" ON "core_content_bookmarks" ("contentTypeId","itemId");--> statement-breakpoint
ALTER TABLE "core_content_bookmarks" ADD CONSTRAINT "core_content_bookmarks_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;