-- Names use the same positions as custom fields. Their values stay on core_users.
INSERT INTO "core_profile_field_categories" ("label", "position")
SELECT '[{"languageCode":"en","value":"General"},{"languageCode":"pl","value":"Ogólne"}]', 0
WHERE NOT EXISTS (SELECT 1 FROM "core_profile_field_categories");
--> statement-breakpoint
WITH first_category AS (
  SELECT "id" FROM "core_profile_field_categories" ORDER BY "position", "id" LIMIT 1
)
INSERT INTO "core_profile_fields" ("key", "type", "categoryId", "position", "label")
SELECT names.key, 'text', first_category.id, names.position, names.label::jsonb
FROM first_category CROSS JOIN (VALUES
  ('firstName', -2, '[{"languageCode":"en","value":"First name"},{"languageCode":"pl","value":"Imię"}]'),
  ('lastName', -1, '[{"languageCode":"en","value":"Last name"},{"languageCode":"pl","value":"Nazwisko"}]')
) AS names(key, position, label);
