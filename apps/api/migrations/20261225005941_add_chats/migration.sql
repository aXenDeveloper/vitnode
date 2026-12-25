CREATE TABLE "chats_summaries" (
	"id" serial PRIMARY KEY,
	"conversationId" integer NOT NULL,
	"userId" integer NOT NULL,
	"afterSequence" integer NOT NULL,
	"throughSequence" integer NOT NULL,
	"locale" varchar(32) NOT NULL,
	"modelId" varchar(100) NOT NULL,
	"promptVersion" integer NOT NULL,
	"scope" varchar(64) NOT NULL,
	"sources" jsonb NOT NULL,
	"content" jsonb NOT NULL,
	"expiresAt" timestamp NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chats_summaries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chats_translations" (
	"id" serial PRIMARY KEY,
	"conversationId" integer NOT NULL,
	"messageId" integer NOT NULL,
	"messageVersion" integer NOT NULL,
	"targetLocale" varchar(32) NOT NULL,
	"sourceLocale" varchar(32),
	"modelId" varchar(100) NOT NULL,
	"promptVersion" integer NOT NULL,
	"scope" varchar(64) NOT NULL,
	"body" jsonb NOT NULL,
	"expiresAt" timestamp NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chats_translations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chats_conversations" (
	"id" serial PRIMARY KEY,
	"kind" varchar(8) NOT NULL,
	"status" varchar(8) DEFAULT 'open' NOT NULL,
	"directLowId" integer,
	"directHighId" integer,
	"initiatorId" integer,
	"ownerId" integer,
	"closedById" integer,
	"requestExpiresAt" timestamp,
	"name" varchar(80),
	"description" varchar(500),
	"avatarFileId" integer,
	"shareHistory" boolean DEFAULT false NOT NULL,
	"lastSequence" integer DEFAULT 0 NOT NULL,
	"mutation" integer DEFAULT 0 NOT NULL,
	"lastMessageAt" timestamp DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"deletedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chats_conversations_kind_check" CHECK ("kind" IN ('direct', 'group', 'global')),
	CONSTRAINT "chats_conversations_status_check" CHECK ("status" IN ('open', 'request', 'declined', 'closed')),
	CONSTRAINT "chats_conversations_pair_check" CHECK ("directLowId" < "directHighId")
);
--> statement-breakpoint
ALTER TABLE "chats_conversations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chats_invites" (
	"id" serial PRIMARY KEY,
	"conversationId" integer NOT NULL,
	"inviterId" integer NOT NULL,
	"inviteeId" integer NOT NULL,
	"status" varchar(9) DEFAULT 'pending' NOT NULL,
	"expiresAt" timestamp NOT NULL,
	"respondedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chats_invites_status_check" CHECK ("status" IN ('pending', 'accepted', 'declined', 'cancelled', 'expired'))
);
--> statement-breakpoint
ALTER TABLE "chats_invites" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chats_members" (
	"id" serial PRIMARY KEY,
	"conversationId" integer NOT NULL,
	"userId" integer NOT NULL,
	"role" varchar(8) DEFAULT 'member' NOT NULL,
	"state" varchar(8) DEFAULT 'active' NOT NULL,
	"visibleAfter" integer DEFAULT 0 NOT NULL,
	"visibleUntil" integer,
	"lastDeliveredSequence" integer DEFAULT 0 NOT NULL,
	"lastReadSequence" integer DEFAULT 0 NOT NULL,
	"markedUnread" boolean DEFAULT false NOT NULL,
	"pinnedAt" timestamp,
	"archivedAt" timestamp,
	"notificationMode" varchar(8),
	"mutedUntil" timestamp,
	"translationMode" varchar(8),
	"joinedAt" timestamp DEFAULT now() NOT NULL,
	"leftAt" timestamp,
	CONSTRAINT "chats_members_role_check" CHECK ("role" IN ('owner', 'admin', 'member')),
	CONSTRAINT "chats_members_state_check" CHECK ("state" IN ('active', 'left', 'removed')),
	CONSTRAINT "chats_members_notification_mode_check" CHECK ("notificationMode" IN ('all', 'mentions', 'none')),
	CONSTRAINT "chats_members_translation_mode_check" CHECK ("translationMode" IN ('off', 'manual', 'auto'))
);
--> statement-breakpoint
ALTER TABLE "chats_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chats_restrictions" (
	"id" serial PRIMARY KEY,
	"userId" integer NOT NULL,
	"actorId" integer,
	"reason" varchar(500) NOT NULL,
	"expiresAt" timestamp NOT NULL,
	"revokedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chats_restrictions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chats_starts" (
	"id" serial PRIMARY KEY,
	"userId" integer NOT NULL,
	"conversationId" integer NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chats_starts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chats_files" (
	"id" serial PRIMARY KEY,
	"conversationId" integer NOT NULL,
	"messageId" integer,
	"scheduledId" integer,
	"uploaderId" integer,
	"fileId" integer,
	"kind" varchar(8) NOT NULL,
	"name" varchar(255) NOT NULL,
	"mimeType" varchar(127) NOT NULL,
	"size" integer NOT NULL,
	"width" integer,
	"height" integer,
	"position" smallint DEFAULT 0 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chats_files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chats_hidden" (
	"userId" integer,
	"messageId" integer,
	CONSTRAINT "chats_hidden_pkey" PRIMARY KEY("userId","messageId")
);
--> statement-breakpoint
ALTER TABLE "chats_hidden" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chats_mentions" (
	"messageId" integer,
	"userId" integer,
	CONSTRAINT "chats_mentions_pkey" PRIMARY KEY("messageId","userId")
);
--> statement-breakpoint
ALTER TABLE "chats_mentions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chats_messages" (
	"id" serial PRIMARY KEY,
	"conversationId" integer NOT NULL,
	"sequence" integer NOT NULL,
	"mutation" integer NOT NULL,
	"senderId" integer,
	"clientId" varchar(64),
	"body" jsonb,
	"text" text DEFAULT '' NOT NULL,
	"search" tsvector GENERATED ALWAYS AS (to_tsvector('simple', "chats_messages"."text")) STORED,
	"system" jsonb,
	"context" jsonb,
	"replyToId" integer,
	"mentionsAll" boolean DEFAULT false NOT NULL,
	"isForwarded" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"editedAt" timestamp,
	"deletedAt" timestamp,
	"deletedById" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chats_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chats_pins" (
	"messageId" integer PRIMARY KEY,
	"conversationId" integer NOT NULL,
	"pinnedById" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chats_pins" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chats_reactions" (
	"messageId" integer,
	"userId" integer,
	"emoji" varchar(64),
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chats_reactions_pkey" PRIMARY KEY("messageId","userId","emoji")
);
--> statement-breakpoint
ALTER TABLE "chats_reactions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chats_scheduled" (
	"id" serial PRIMARY KEY,
	"conversationId" integer NOT NULL,
	"senderId" integer NOT NULL,
	"body" jsonb NOT NULL,
	"replyToId" integer,
	"sendAt" timestamp NOT NULL,
	"timeZone" varchar(64) NOT NULL,
	"status" varchar(9) DEFAULT 'pending' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"messageId" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chats_scheduled_status_check" CHECK ("status" IN ('pending', 'sent', 'cancelled', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "chats_scheduled" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chats_preferences" (
	"userId" integer PRIMARY KEY,
	"allowDirect" boolean DEFAULT true NOT NULL,
	"allowInvites" boolean DEFAULT true NOT NULL,
	"shareReceipts" boolean DEFAULT true NOT NULL,
	"shareTyping" boolean DEFAULT true NOT NULL,
	"aiPrivate" boolean DEFAULT false NOT NULL,
	"aiGlobal" boolean DEFAULT false NOT NULL,
	"values" jsonb NOT NULL,
	"aiRevision" integer DEFAULT 0 NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chats_preferences" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "chats_settings" (
	"id" integer PRIMARY KEY DEFAULT 1,
	"values" jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"updatedById" integer,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chats_settings_singleton_check" CHECK ("id" = 1)
);
--> statement-breakpoint
ALTER TABLE "chats_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE UNIQUE INDEX "chats_summaries_key" ON "chats_summaries" ("userId","conversationId","afterSequence","throughSequence","locale","scope");--> statement-breakpoint
CREATE INDEX "chats_summaries_conversation_idx" ON "chats_summaries" ("conversationId");--> statement-breakpoint
CREATE INDEX "chats_summaries_expiry_idx" ON "chats_summaries" ("expiresAt");--> statement-breakpoint
CREATE UNIQUE INDEX "chats_translations_key" ON "chats_translations" ("messageId","messageVersion","targetLocale","modelId","promptVersion","scope");--> statement-breakpoint
CREATE INDEX "chats_translations_conversation_idx" ON "chats_translations" ("conversationId");--> statement-breakpoint
CREATE INDEX "chats_translations_expiry_idx" ON "chats_translations" ("expiresAt");--> statement-breakpoint
CREATE UNIQUE INDEX "chats_conversations_pair_key" ON "chats_conversations" ("directLowId","directHighId") WHERE "kind" = 'direct';--> statement-breakpoint
CREATE UNIQUE INDEX "chats_conversations_global_key" ON "chats_conversations" ("kind") WHERE "kind" = 'global';--> statement-breakpoint
CREATE INDEX "chats_conversations_initiator_idx" ON "chats_conversations" ("initiatorId") WHERE "kind" = 'direct' AND "status" = 'open';--> statement-breakpoint
CREATE INDEX "chats_conversations_owner_idx" ON "chats_conversations" ("ownerId") WHERE "kind" = 'group' AND "deletedAt" IS NULL;--> statement-breakpoint
CREATE INDEX "chats_conversations_request_expiry_idx" ON "chats_conversations" ("requestExpiresAt") WHERE "status" = 'request';--> statement-breakpoint
CREATE UNIQUE INDEX "chats_invites_pending_key" ON "chats_invites" ("conversationId","inviteeId") WHERE "status" = 'pending';--> statement-breakpoint
CREATE INDEX "chats_invites_invitee_idx" ON "chats_invites" ("inviteeId","createdAt") WHERE "status" = 'pending';--> statement-breakpoint
CREATE INDEX "chats_invites_inviter_idx" ON "chats_invites" ("inviterId");--> statement-breakpoint
CREATE INDEX "chats_invites_expiry_idx" ON "chats_invites" ("expiresAt") WHERE "status" = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX "chats_members_active_key" ON "chats_members" ("conversationId","userId") WHERE "state" = 'active';--> statement-breakpoint
CREATE INDEX "chats_members_conversation_idx" ON "chats_members" ("conversationId","userId");--> statement-breakpoint
CREATE INDEX "chats_members_inbox_idx" ON "chats_members" ("userId","conversationId") WHERE "state" = 'active';--> statement-breakpoint
CREATE INDEX "chats_restrictions_user_idx" ON "chats_restrictions" ("userId","expiresAt");--> statement-breakpoint
CREATE INDEX "chats_starts_user_created_idx" ON "chats_starts" ("userId","createdAt");--> statement-breakpoint
CREATE INDEX "chats_files_message_idx" ON "chats_files" ("messageId");--> statement-breakpoint
CREATE INDEX "chats_files_conversation_idx" ON "chats_files" ("conversationId","messageId");--> statement-breakpoint
CREATE INDEX "chats_files_file_idx" ON "chats_files" ("fileId");--> statement-breakpoint
CREATE INDEX "chats_files_uploader_idx" ON "chats_files" ("uploaderId");--> statement-breakpoint
CREATE INDEX "chats_files_unsent_idx" ON "chats_files" ("createdAt") WHERE "messageId" IS NULL;--> statement-breakpoint
CREATE INDEX "chats_files_scheduled_idx" ON "chats_files" ("scheduledId") WHERE "scheduledId" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "chats_hidden_message_idx" ON "chats_hidden" ("messageId");--> statement-breakpoint
CREATE INDEX "chats_mentions_user_idx" ON "chats_mentions" ("userId","messageId");--> statement-breakpoint
CREATE UNIQUE INDEX "chats_messages_sequence_key" ON "chats_messages" ("conversationId","sequence");--> statement-breakpoint
CREATE UNIQUE INDEX "chats_messages_client_key" ON "chats_messages" ("conversationId","senderId","clientId") WHERE "clientId" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "chats_messages_mutation_idx" ON "chats_messages" ("conversationId","mutation");--> statement-breakpoint
CREATE INDEX "chats_messages_sender_idx" ON "chats_messages" ("senderId","createdAt");--> statement-breakpoint
CREATE INDEX "chats_messages_created_idx" ON "chats_messages" ("createdAt");--> statement-breakpoint
CREATE INDEX "chats_messages_reply_idx" ON "chats_messages" ("replyToId") WHERE "replyToId" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "chats_messages_deleted_by_idx" ON "chats_messages" ("deletedById") WHERE "deletedById" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "chats_messages_search_idx" ON "chats_messages" USING gin ("search");--> statement-breakpoint
CREATE INDEX "chats_pins_conversation_idx" ON "chats_pins" ("conversationId","createdAt");--> statement-breakpoint
CREATE INDEX "chats_reactions_user_idx" ON "chats_reactions" ("userId");--> statement-breakpoint
CREATE INDEX "chats_scheduled_due_idx" ON "chats_scheduled" ("sendAt") WHERE "status" = 'pending';--> statement-breakpoint
CREATE INDEX "chats_scheduled_sender_idx" ON "chats_scheduled" ("senderId","status","sendAt");--> statement-breakpoint
CREATE INDEX "chats_scheduled_conversation_idx" ON "chats_scheduled" ("conversationId");--> statement-breakpoint
CREATE INDEX "chats_scheduled_reply_idx" ON "chats_scheduled" ("replyToId") WHERE "replyToId" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "chats_scheduled_message_idx" ON "chats_scheduled" ("messageId") WHERE "messageId" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "chats_summaries" ADD CONSTRAINT "chats_summaries_conversationId_chats_conversations_id_fkey" FOREIGN KEY ("conversationId") REFERENCES "chats_conversations"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chats_summaries" ADD CONSTRAINT "chats_summaries_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chats_translations" ADD CONSTRAINT "chats_translations_conversationId_chats_conversations_id_fkey" FOREIGN KEY ("conversationId") REFERENCES "chats_conversations"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chats_translations" ADD CONSTRAINT "chats_translations_messageId_chats_messages_id_fkey" FOREIGN KEY ("messageId") REFERENCES "chats_messages"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chats_conversations" ADD CONSTRAINT "chats_conversations_directLowId_core_users_id_fkey" FOREIGN KEY ("directLowId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "chats_conversations" ADD CONSTRAINT "chats_conversations_directHighId_core_users_id_fkey" FOREIGN KEY ("directHighId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "chats_conversations" ADD CONSTRAINT "chats_conversations_initiatorId_core_users_id_fkey" FOREIGN KEY ("initiatorId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "chats_conversations" ADD CONSTRAINT "chats_conversations_ownerId_core_users_id_fkey" FOREIGN KEY ("ownerId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "chats_conversations" ADD CONSTRAINT "chats_conversations_closedById_core_users_id_fkey" FOREIGN KEY ("closedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "chats_conversations" ADD CONSTRAINT "chats_conversations_avatarFileId_core_files_id_fkey" FOREIGN KEY ("avatarFileId") REFERENCES "core_files"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "chats_invites" ADD CONSTRAINT "chats_invites_conversationId_chats_conversations_id_fkey" FOREIGN KEY ("conversationId") REFERENCES "chats_conversations"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chats_invites" ADD CONSTRAINT "chats_invites_inviterId_core_users_id_fkey" FOREIGN KEY ("inviterId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chats_invites" ADD CONSTRAINT "chats_invites_inviteeId_core_users_id_fkey" FOREIGN KEY ("inviteeId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chats_members" ADD CONSTRAINT "chats_members_conversationId_chats_conversations_id_fkey" FOREIGN KEY ("conversationId") REFERENCES "chats_conversations"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chats_members" ADD CONSTRAINT "chats_members_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chats_restrictions" ADD CONSTRAINT "chats_restrictions_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chats_restrictions" ADD CONSTRAINT "chats_restrictions_actorId_core_users_id_fkey" FOREIGN KEY ("actorId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "chats_starts" ADD CONSTRAINT "chats_starts_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chats_files" ADD CONSTRAINT "chats_files_conversationId_chats_conversations_id_fkey" FOREIGN KEY ("conversationId") REFERENCES "chats_conversations"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chats_files" ADD CONSTRAINT "chats_files_messageId_chats_messages_id_fkey" FOREIGN KEY ("messageId") REFERENCES "chats_messages"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "chats_files" ADD CONSTRAINT "chats_files_scheduledId_chats_scheduled_id_fkey" FOREIGN KEY ("scheduledId") REFERENCES "chats_scheduled"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "chats_files" ADD CONSTRAINT "chats_files_uploaderId_core_users_id_fkey" FOREIGN KEY ("uploaderId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "chats_files" ADD CONSTRAINT "chats_files_fileId_core_files_id_fkey" FOREIGN KEY ("fileId") REFERENCES "core_files"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "chats_hidden" ADD CONSTRAINT "chats_hidden_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chats_hidden" ADD CONSTRAINT "chats_hidden_messageId_chats_messages_id_fkey" FOREIGN KEY ("messageId") REFERENCES "chats_messages"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chats_mentions" ADD CONSTRAINT "chats_mentions_messageId_chats_messages_id_fkey" FOREIGN KEY ("messageId") REFERENCES "chats_messages"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chats_mentions" ADD CONSTRAINT "chats_mentions_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chats_messages" ADD CONSTRAINT "chats_messages_conversationId_chats_conversations_id_fkey" FOREIGN KEY ("conversationId") REFERENCES "chats_conversations"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chats_messages" ADD CONSTRAINT "chats_messages_senderId_core_users_id_fkey" FOREIGN KEY ("senderId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "chats_messages" ADD CONSTRAINT "chats_messages_replyToId_chats_messages_id_fkey" FOREIGN KEY ("replyToId") REFERENCES "chats_messages"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "chats_messages" ADD CONSTRAINT "chats_messages_deletedById_core_users_id_fkey" FOREIGN KEY ("deletedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "chats_pins" ADD CONSTRAINT "chats_pins_messageId_chats_messages_id_fkey" FOREIGN KEY ("messageId") REFERENCES "chats_messages"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chats_pins" ADD CONSTRAINT "chats_pins_conversationId_chats_conversations_id_fkey" FOREIGN KEY ("conversationId") REFERENCES "chats_conversations"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chats_pins" ADD CONSTRAINT "chats_pins_pinnedById_core_users_id_fkey" FOREIGN KEY ("pinnedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "chats_reactions" ADD CONSTRAINT "chats_reactions_messageId_chats_messages_id_fkey" FOREIGN KEY ("messageId") REFERENCES "chats_messages"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chats_reactions" ADD CONSTRAINT "chats_reactions_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chats_scheduled" ADD CONSTRAINT "chats_scheduled_conversationId_chats_conversations_id_fkey" FOREIGN KEY ("conversationId") REFERENCES "chats_conversations"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chats_scheduled" ADD CONSTRAINT "chats_scheduled_senderId_core_users_id_fkey" FOREIGN KEY ("senderId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chats_scheduled" ADD CONSTRAINT "chats_scheduled_replyToId_chats_messages_id_fkey" FOREIGN KEY ("replyToId") REFERENCES "chats_messages"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "chats_scheduled" ADD CONSTRAINT "chats_scheduled_messageId_chats_messages_id_fkey" FOREIGN KEY ("messageId") REFERENCES "chats_messages"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "chats_preferences" ADD CONSTRAINT "chats_preferences_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chats_settings" ADD CONSTRAINT "chats_settings_updatedById_core_users_id_fkey" FOREIGN KEY ("updatedById") REFERENCES "core_users"("id") ON DELETE SET NULL;