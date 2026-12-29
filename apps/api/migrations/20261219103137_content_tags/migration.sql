CREATE TABLE "core_content_tags" (
	"contentTypeId" varchar(100),
	"itemId" varchar(64),
	"tagId" integer,
	"position" smallint DEFAULT 0 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_content_tags_pkey" PRIMARY KEY("contentTypeId","itemId","tagId")
);
--> statement-breakpoint
ALTER TABLE "core_content_tags" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_tag_aliases" (
	"slug" varchar(80) PRIMARY KEY,
	"tagId" integer NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_tag_aliases" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_tags" (
	"id" serial PRIMARY KEY,
	"label" varchar(80) NOT NULL,
	"key" varchar(160) NOT NULL,
	"slug" varchar(80) NOT NULL,
	"status" varchar(16) DEFAULT 'active' NOT NULL,
	"mergedIntoId" integer,
	"createdBy" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_tags" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core_search_index" ADD COLUMN "tagIds" integer[] DEFAULT '{}'::integer[] NOT NULL;--> statement-breakpoint
ALTER TABLE "core_search_index" ADD COLUMN "tagLabels" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "core_search_index" DROP COLUMN "search_vector";--> statement-breakpoint
ALTER TABLE "core_search_index" ADD COLUMN "search_vector" tsvector GENERATED ALWAYS AS (setweight(to_tsvector(CASE lower(split_part("core_search_index"."languageCode", '-', 1)) WHEN 'da' THEN 'danish'::regconfig WHEN 'de' THEN 'german'::regconfig WHEN 'en' THEN 'english'::regconfig WHEN 'es' THEN 'spanish'::regconfig WHEN 'fi' THEN 'finnish'::regconfig WHEN 'fr' THEN 'french'::regconfig WHEN 'hu' THEN 'hungarian'::regconfig WHEN 'it' THEN 'italian'::regconfig WHEN 'nl' THEN 'dutch'::regconfig WHEN 'no' THEN 'norwegian'::regconfig WHEN 'pl' THEN 'polish'::regconfig WHEN 'pt' THEN 'portuguese'::regconfig WHEN 'ro' THEN 'romanian'::regconfig WHEN 'ru' THEN 'russian'::regconfig WHEN 'sv' THEN 'swedish'::regconfig WHEN 'tr' THEN 'turkish'::regconfig ELSE 'simple'::regconfig END, coalesce("core_search_index"."title", '')), 'A') || setweight(to_tsvector(CASE lower(split_part("core_search_index"."languageCode", '-', 1)) WHEN 'da' THEN 'danish'::regconfig WHEN 'de' THEN 'german'::regconfig WHEN 'en' THEN 'english'::regconfig WHEN 'es' THEN 'spanish'::regconfig WHEN 'fi' THEN 'finnish'::regconfig WHEN 'fr' THEN 'french'::regconfig WHEN 'hu' THEN 'hungarian'::regconfig WHEN 'it' THEN 'italian'::regconfig WHEN 'nl' THEN 'dutch'::regconfig WHEN 'no' THEN 'norwegian'::regconfig WHEN 'pl' THEN 'polish'::regconfig WHEN 'pt' THEN 'portuguese'::regconfig WHEN 'ro' THEN 'romanian'::regconfig WHEN 'ru' THEN 'russian'::regconfig WHEN 'sv' THEN 'swedish'::regconfig WHEN 'tr' THEN 'turkish'::regconfig ELSE 'simple'::regconfig END, coalesce("core_search_index"."tagLabels", '')), 'B') || setweight(to_tsvector(CASE lower(split_part("core_search_index"."languageCode", '-', 1)) WHEN 'da' THEN 'danish'::regconfig WHEN 'de' THEN 'german'::regconfig WHEN 'en' THEN 'english'::regconfig WHEN 'es' THEN 'spanish'::regconfig WHEN 'fi' THEN 'finnish'::regconfig WHEN 'fr' THEN 'french'::regconfig WHEN 'hu' THEN 'hungarian'::regconfig WHEN 'it' THEN 'italian'::regconfig WHEN 'nl' THEN 'dutch'::regconfig WHEN 'no' THEN 'norwegian'::regconfig WHEN 'pl' THEN 'polish'::regconfig WHEN 'pt' THEN 'portuguese'::regconfig WHEN 'ro' THEN 'romanian'::regconfig WHEN 'ru' THEN 'russian'::regconfig WHEN 'sv' THEN 'swedish'::regconfig WHEN 'tr' THEN 'turkish'::regconfig ELSE 'simple'::regconfig END, coalesce("core_search_index"."content", '')), 'B')) STORED;--> statement-breakpoint
CREATE INDEX "core_search_index_tag_ids_idx" ON "core_search_index" USING gin ("tagIds");--> statement-breakpoint
CREATE INDEX "core_content_tags_tag_idx" ON "core_content_tags" ("tagId","contentTypeId","itemId");--> statement-breakpoint
CREATE INDEX "core_tag_aliases_tag_idx" ON "core_tag_aliases" ("tagId");--> statement-breakpoint
CREATE UNIQUE INDEX "core_tags_key_unique" ON "core_tags" ("key");--> statement-breakpoint
CREATE UNIQUE INDEX "core_tags_slug_unique" ON "core_tags" ("slug");--> statement-breakpoint
CREATE INDEX "core_tags_status_idx" ON "core_tags" ("status","label");--> statement-breakpoint
CREATE INDEX "core_tags_merged_into_idx" ON "core_tags" ("mergedIntoId") WHERE "mergedIntoId" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "core_search_index_search_vector_idx" ON "core_search_index" USING gin ("search_vector");--> statement-breakpoint
ALTER TABLE "core_content_tags" ADD CONSTRAINT "core_content_tags_tagId_core_tags_id_fkey" FOREIGN KEY ("tagId") REFERENCES "core_tags"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_tag_aliases" ADD CONSTRAINT "core_tag_aliases_tagId_core_tags_id_fkey" FOREIGN KEY ("tagId") REFERENCES "core_tags"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_tags" ADD CONSTRAINT "core_tags_mergedIntoId_core_tags_id_fkey" FOREIGN KEY ("mergedIntoId") REFERENCES "core_tags"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_tags" ADD CONSTRAINT "core_tags_createdBy_core_users_id_fkey" FOREIGN KEY ("createdBy") REFERENCES "core_users"("id") ON DELETE SET NULL;