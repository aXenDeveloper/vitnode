CREATE TABLE "core_profile_field_categories" (
	"id" serial PRIMARY KEY,
	"label" jsonb NOT NULL,
	"position" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_profile_field_categories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core_profile_fields" ADD COLUMN "categoryId" integer;
--> statement-breakpoint
INSERT INTO "core_profile_field_categories" ("label", "position")
VALUES ('[{"languageCode":"en","value":"General"},{"languageCode":"pl","value":"Ogólne"}]', 0);
--> statement-breakpoint
-- Preserve translated headings from fields created before categories had IDs.
INSERT INTO "core_profile_field_categories" ("label", "position")
SELECT "settings"->'category', row_number() OVER (ORDER BY min("position"), min("id"))::integer
FROM "core_profile_fields"
WHERE jsonb_typeof("settings"->'category') = 'array' AND "settings"->'category' <> '[]'::jsonb
GROUP BY "settings"->'category';
--> statement-breakpoint
UPDATE "core_profile_fields" f SET "categoryId" = COALESCE(
  (SELECT "id" FROM "core_profile_field_categories" WHERE "position" > 0 AND "label" = f."settings"->'category'),
  (SELECT "id" FROM "core_profile_field_categories" WHERE "position" = 0)
), "settings" = "settings" - 'category';
--> statement-breakpoint
ALTER TABLE "core_profile_fields" ALTER COLUMN "categoryId" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "core_profile_fields" ADD CONSTRAINT "core_profile_fields_SbBQ3ukYMUu3_fkey" FOREIGN KEY ("categoryId") REFERENCES "core_profile_field_categories"("id") ON DELETE RESTRICT;