CREATE TABLE "commerce_customers" (
	"id" serial PRIMARY KEY,
	"userId" integer UNIQUE
);
--> statement-breakpoint
ALTER TABLE "commerce_customers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "commerce_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"customerId" integer NOT NULL,
	"key" uuid NOT NULL,
	"item" jsonb NOT NULL,
	"state" text NOT NULL,
	"reason" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commerce_orders_customerId_key_unique" UNIQUE("customerId","key")
);
--> statement-breakpoint
ALTER TABLE "commerce_orders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "commerce_customers" ADD CONSTRAINT "commerce_customers_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "commerce_orders" ADD CONSTRAINT "commerce_orders_customerId_commerce_customers_id_fkey" FOREIGN KEY ("customerId") REFERENCES "commerce_customers"("id");