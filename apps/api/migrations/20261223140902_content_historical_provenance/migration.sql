CREATE TABLE "forum_comments_attributions" (
	"itemId" integer,
	"field" varchar(100),
	"state" varchar(16) NOT NULL,
	"name" varchar(255),
	"revision" integer DEFAULT 1 NOT NULL,
	"anonymizedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "forum_comments_attributions_pk" PRIMARY KEY("itemId","field"),
	CONSTRAINT "forum_comments_attributions_name_check" CHECK (("state" = 'guest') = ("name" IS NOT NULL)),
	CONSTRAINT "forum_comments_attributions_anonymized_check" CHECK (CASE WHEN "anonymizedAt" IS NULL THEN "state" <> 'anonymous' ELSE "state" IN ('anonymous', 'withdrawn') END)
);
--> statement-breakpoint
ALTER TABLE "forum_comments_attributions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forum_comments_file_bindings" (
	"id" serial PRIMARY KEY,
	"itemId" integer NOT NULL,
	"field" varchar(100) NOT NULL,
	"languageId" integer,
	"fileId" integer NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"revokedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "forum_comments_file_bindings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forum_topics_attributions" (
	"itemId" integer,
	"field" varchar(100),
	"state" varchar(16) NOT NULL,
	"name" varchar(255),
	"revision" integer DEFAULT 1 NOT NULL,
	"anonymizedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "forum_topics_attributions_pk" PRIMARY KEY("itemId","field"),
	CONSTRAINT "forum_topics_attributions_name_check" CHECK (("state" = 'guest') = ("name" IS NOT NULL)),
	CONSTRAINT "forum_topics_attributions_anonymized_check" CHECK (CASE WHEN "anonymizedAt" IS NULL THEN "state" <> 'anonymous' ELSE "state" IN ('anonymous', 'withdrawn') END)
);
--> statement-breakpoint
ALTER TABLE "forum_topics_attributions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "forum_topics_file_bindings" (
	"id" serial PRIMARY KEY,
	"itemId" integer NOT NULL,
	"field" varchar(100) NOT NULL,
	"languageId" integer,
	"fileId" integer NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"revokedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "forum_topics_file_bindings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE UNIQUE INDEX "forum_comments_file_bindings_shared_key" ON "forum_comments_file_bindings" ("itemId","field","fileId") WHERE "languageId" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "forum_comments_file_bindings_locale_key" ON "forum_comments_file_bindings" ("itemId","languageId","field","fileId") WHERE "languageId" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "forum_comments_file_bindings_item_id_idx" ON "forum_comments_file_bindings" ("itemId");--> statement-breakpoint
CREATE INDEX "forum_comments_file_bindings_file_id_idx" ON "forum_comments_file_bindings" ("fileId");--> statement-breakpoint
CREATE UNIQUE INDEX "forum_topics_file_bindings_shared_key" ON "forum_topics_file_bindings" ("itemId","field","fileId") WHERE "languageId" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "forum_topics_file_bindings_locale_key" ON "forum_topics_file_bindings" ("itemId","languageId","field","fileId") WHERE "languageId" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "forum_topics_file_bindings_item_id_idx" ON "forum_topics_file_bindings" ("itemId");--> statement-breakpoint
CREATE INDEX "forum_topics_file_bindings_file_id_idx" ON "forum_topics_file_bindings" ("fileId");--> statement-breakpoint
ALTER TABLE "forum_comments_attributions" ADD CONSTRAINT "forum_comments_attributions_itemId_forum_comments_id_fkey" FOREIGN KEY ("itemId") REFERENCES "forum_comments"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_comments_file_bindings" ADD CONSTRAINT "forum_comments_file_bindings_itemId_forum_comments_id_fkey" FOREIGN KEY ("itemId") REFERENCES "forum_comments"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_comments_file_bindings" ADD CONSTRAINT "forum_comments_file_bindings_fileId_core_files_id_fkey" FOREIGN KEY ("fileId") REFERENCES "core_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_topics_attributions" ADD CONSTRAINT "forum_topics_attributions_itemId_forum_topics_id_fkey" FOREIGN KEY ("itemId") REFERENCES "forum_topics"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_topics_file_bindings" ADD CONSTRAINT "forum_topics_file_bindings_itemId_forum_topics_id_fkey" FOREIGN KEY ("itemId") REFERENCES "forum_topics"("id") ON DELETE CASCADE ON UPDATE CASCADE;--> statement-breakpoint
ALTER TABLE "forum_topics_file_bindings" ADD CONSTRAINT "forum_topics_file_bindings_fileId_core_files_id_fkey" FOREIGN KEY ("fileId") REFERENCES "core_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;