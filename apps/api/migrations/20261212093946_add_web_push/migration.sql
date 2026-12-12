CREATE TABLE "core_push_subscriptions" (
	"id" serial PRIMARY KEY,
	"userId" integer NOT NULL,
	"deviceId" integer NOT NULL,
	"endpoint" varchar(2048) NOT NULL UNIQUE,
	"p256dh" varchar(255) NOT NULL,
	"auth" varchar(255) NOT NULL,
	"consecutiveFailures" integer DEFAULT 0 NOT NULL,
	"lastSuccessAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_push_subscriptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core_notification_user_state" ADD COLUMN "pushPreviews" boolean DEFAULT true NOT NULL;--> statement-breakpoint
CREATE INDEX "core_push_subscriptions_user_idx" ON "core_push_subscriptions" ("userId");--> statement-breakpoint
CREATE INDEX "core_push_subscriptions_device_idx" ON "core_push_subscriptions" ("deviceId");--> statement-breakpoint
ALTER TABLE "core_push_subscriptions" ADD CONSTRAINT "core_push_subscriptions_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_push_subscriptions" ADD CONSTRAINT "core_push_subscriptions_Wnv6caz8aIgB_fkey" FOREIGN KEY ("deviceId") REFERENCES "core_sessions_known_devices"("id") ON DELETE CASCADE;