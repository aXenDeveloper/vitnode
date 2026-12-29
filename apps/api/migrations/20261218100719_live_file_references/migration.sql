ALTER TABLE "core_content_documents" ADD COLUMN "fileIds" integer[];--> statement-breakpoint
CREATE INDEX "core_content_documents_file_ids_idx" ON "core_content_documents" USING gin ("fileIds");--> statement-breakpoint
CREATE INDEX "core_content_documents_unindexed_idx" ON "core_content_documents" ("id") WHERE ("fileIds" is null);