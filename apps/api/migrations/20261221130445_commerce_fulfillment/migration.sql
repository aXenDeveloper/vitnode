CREATE TABLE "commerce_fulfillments" (
	"key" text PRIMARY KEY,
	"orderId" uuid NOT NULL,
	"position" integer NOT NULL,
	"action" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" jsonb DEFAULT '[]' NOT NULL,
	"receipt" text,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commerce_fulfillments_orderId_position_unique" UNIQUE("orderId","position")
);
--> statement-breakpoint
ALTER TABLE "commerce_fulfillments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "commerce_orders" ADD COLUMN "actions" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "commerce_fulfillments" ADD CONSTRAINT "commerce_fulfillments_orderId_commerce_orders_id_fkey" FOREIGN KEY ("orderId") REFERENCES "commerce_orders"("id");