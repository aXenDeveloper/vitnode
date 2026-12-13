CREATE TABLE "core_webhook_deliveries" (
	"id" uuid PRIMARY KEY,
	"webhookId" integer NOT NULL,
	"eventId" uuid NOT NULL,
	"eventName" varchar(200) NOT NULL,
	"body" text NOT NULL,
	"status" varchar(16) NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"responseStatus" integer,
	"responseBody" varchar(1024),
	"durationMs" integer,
	"error" varchar(255),
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"lastAttemptAt" timestamp,
	"completedAt" timestamp
);
--> statement-breakpoint
ALTER TABLE "core_webhook_deliveries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_webhooks" (
	"id" serial PRIMARY KEY,
	"name" varchar(100) NOT NULL,
	"url" varchar(2048) NOT NULL,
	"secret" text NOT NULL,
	"previousSecret" text,
	"previousSecretExpiresAt" timestamp,
	"events" jsonb NOT NULL,
	"includePersonalData" boolean DEFAULT false NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"disabledReason" varchar(32),
	"consecutiveFailures" integer DEFAULT 0 NOT NULL,
	"failingSince" timestamp,
	"lastSuccessAt" timestamp,
	"createdById" integer,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_webhooks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "core_webhook_deliveries_webhook_idx" ON "core_webhook_deliveries" ("webhookId","createdAt");--> statement-breakpoint
CREATE INDEX "core_webhook_deliveries_created_idx" ON "core_webhook_deliveries" ("createdAt") WHERE "status" <> 'pending';--> statement-breakpoint
ALTER TABLE "core_webhook_deliveries" ADD CONSTRAINT "core_webhook_deliveries_webhookId_core_webhooks_id_fkey" FOREIGN KEY ("webhookId") REFERENCES "core_webhooks"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_webhooks" ADD CONSTRAINT "core_webhooks_createdById_core_users_id_fkey" FOREIGN KEY ("createdById") REFERENCES "core_users"("id") ON DELETE SET NULL;