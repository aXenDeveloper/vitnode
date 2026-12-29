CREATE TABLE "core_media_favorites" (
	"fileId" integer NOT NULL,
	"userId" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_media_favorites" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_media_folders" (
	"id" serial PRIMARY KEY,
	"name" varchar(255) NOT NULL,
	"userId" integer NOT NULL,
	"parentId" integer,
	"trashedAt" timestamp,
	"expiresAt" timestamp
);
--> statement-breakpoint
ALTER TABLE "core_media_folders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core_files" ADD COLUMN "mediaFolderId" integer;--> statement-breakpoint
ALTER TABLE "core_files" ADD COLUMN "mediaTags" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "core_files" ADD COLUMN "mediaUpdatedAt" timestamp;--> statement-breakpoint
ALTER TABLE "core_files" ADD COLUMN "mediaTrashedAt" timestamp;--> statement-breakpoint
ALTER TABLE "core_files" ADD COLUMN "mediaExpiresAt" timestamp;--> statement-breakpoint
ALTER TABLE "core_files" ADD COLUMN "mediaVersionOf" integer;--> statement-breakpoint
ALTER TABLE "core_roles" ADD COLUMN "mediaSettings" jsonb DEFAULT '{"upload":false,"folders":false,"rename":false,"move":false,"duplicate":false,"reuse":true,"remove":true,"restore":true,"purge":false,"edit":false,"replace":false,"uploadFolders":false,"zip":false,"ai":false,"maxBytes":20971520,"maxFiles":1000,"maxFolders":50,"maxDepth":5,"maxBatch":20,"maxDailyBytes":209715200,"maxDimension":4096,"trashDays":30,"extensions":[],"mimeTypes":[]}' NOT NULL;--> statement-breakpoint
CREATE INDEX "core_media_files_folder_idx" ON "core_files" ("userId","mediaFolderId","id");--> statement-breakpoint
CREATE INDEX "core_media_files_expiry_idx" ON "core_files" ("mediaExpiresAt") WHERE "mediaExpiresAt" is not null;--> statement-breakpoint
CREATE INDEX "core_media_files_version_idx" ON "core_files" ("mediaVersionOf") WHERE "mediaVersionOf" is not null;--> statement-breakpoint
CREATE INDEX "core_media_files_fingerprint_idx" ON "core_files" ("userId","fingerprint");--> statement-breakpoint
CREATE UNIQUE INDEX "core_media_favorites_unique" ON "core_media_favorites" ("userId","fileId");--> statement-breakpoint
CREATE INDEX "core_media_folders_user_idx" ON "core_media_folders" ("userId","parentId");--> statement-breakpoint
CREATE INDEX "core_media_folders_expires_idx" ON "core_media_folders" ("expiresAt") WHERE "expiresAt" is not null;--> statement-breakpoint
ALTER TABLE "core_files" ADD CONSTRAINT "core_files_mediaFolderId_core_media_folders_id_fkey" FOREIGN KEY ("mediaFolderId") REFERENCES "core_media_folders"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_files" ADD CONSTRAINT "core_files_mediaVersionOf_core_files_id_fkey" FOREIGN KEY ("mediaVersionOf") REFERENCES "core_files"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_media_favorites" ADD CONSTRAINT "core_media_favorites_fileId_core_files_id_fkey" FOREIGN KEY ("fileId") REFERENCES "core_files"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_media_favorites" ADD CONSTRAINT "core_media_favorites_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_media_folders" ADD CONSTRAINT "core_media_folders_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_media_folders" ADD CONSTRAINT "core_media_folders_parentId_core_media_folders_id_fkey" FOREIGN KEY ("parentId") REFERENCES "core_media_folders"("id") ON DELETE SET NULL;