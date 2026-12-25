ALTER TABLE "core_roles" ALTER COLUMN "allowUploadFiles" SET DEFAULT true;--> statement-breakpoint
UPDATE "core_roles" SET "allowUploadFiles" = true WHERE "guest" = false;