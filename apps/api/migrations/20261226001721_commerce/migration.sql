CREATE TABLE "core_payment_refunds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"paymentId" uuid NOT NULL,
	"key" text NOT NULL UNIQUE,
	"amount" integer NOT NULL,
	"providerRefundId" text,
	"status" text NOT NULL,
	"external" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_refund_amount_positive" CHECK ("amount">0)
);
--> statement-breakpoint
ALTER TABLE "core_payment_refunds" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_role_contributions" (
	"key" text PRIMARY KEY,
	"grantId" integer NOT NULL,
	"userId" integer NOT NULL,
	"roleId" integer NOT NULL,
	"days" integer NOT NULL,
	"previousEnd" timestamp,
	"startsAt" timestamp NOT NULL,
	"endsAt" timestamp NOT NULL,
	"reversedAt" timestamp
);
--> statement-breakpoint
ALTER TABLE "core_role_contributions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "commerce_prices" (
	"id" serial PRIMARY KEY,
	"productId" integer NOT NULL,
	"revision" integer NOT NULL,
	"channel" text NOT NULL,
	"variant" text NOT NULL,
	"amount" integer NOT NULL,
	"currency" text NOT NULL,
	"startsAt" timestamp with time zone NOT NULL,
	"endsAt" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "commerce_prices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "commerce_products" (
	"id" serial PRIMARY KEY,
	"storeId" integer DEFAULT 1 NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"source" text NOT NULL UNIQUE,
	"status" text NOT NULL,
	"variants" jsonb NOT NULL,
	"revision" integer NOT NULL,
	"currency" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "commerce_products" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "commerce_customers" (
	"id" serial PRIMARY KEY,
	"userId" integer UNIQUE
);
--> statement-breakpoint
ALTER TABLE "commerce_customers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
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
CREATE TABLE "commerce_order_settlements" (
	"paymentId" uuid PRIMARY KEY,
	"orderId" uuid NOT NULL,
	"status" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "commerce_order_settlements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "commerce_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"customerId" integer NOT NULL,
	"key" uuid NOT NULL,
	"actions" jsonb DEFAULT '[]' NOT NULL,
	"item" jsonb NOT NULL,
	"state" text NOT NULL,
	"reason" text,
	"providerId" text,
	"providerType" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commerce_orders_customerId_key_unique" UNIQUE("customerId","key")
);
--> statement-breakpoint
ALTER TABLE "commerce_orders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "commerce_refunds" (
	"refundId" uuid PRIMARY KEY,
	"orderId" uuid NOT NULL,
	"correction" text DEFAULT 'pending' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "commerce_refunds" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "commerce_store" (
	"id" integer PRIMARY KEY,
	"seller" text DEFAULT 'owner' NOT NULL,
	"channel" text DEFAULT 'direct' NOT NULL,
	"name" text NOT NULL,
	"currency" text NOT NULL,
	"timezone" text NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "commerce_store" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE UNIQUE INDEX "core_refund_provider" ON "core_payment_refunds" ("paymentId","providerRefundId");--> statement-breakpoint
CREATE INDEX "core_role_contributions_grant_idx" ON "core_role_contributions" ("grantId");--> statement-breakpoint
ALTER TABLE "core_payment_refunds" ADD CONSTRAINT "core_payment_refunds_paymentId_core_payments_id_fkey" FOREIGN KEY ("paymentId") REFERENCES "core_payments"("id");--> statement-breakpoint
ALTER TABLE "commerce_prices" ADD CONSTRAINT "commerce_prices_productId_commerce_products_id_fkey" FOREIGN KEY ("productId") REFERENCES "commerce_products"("id");--> statement-breakpoint
ALTER TABLE "commerce_products" ADD CONSTRAINT "commerce_products_storeId_commerce_store_id_fkey" FOREIGN KEY ("storeId") REFERENCES "commerce_store"("id");--> statement-breakpoint
ALTER TABLE "commerce_customers" ADD CONSTRAINT "commerce_customers_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "commerce_fulfillments" ADD CONSTRAINT "commerce_fulfillments_orderId_commerce_orders_id_fkey" FOREIGN KEY ("orderId") REFERENCES "commerce_orders"("id");--> statement-breakpoint
ALTER TABLE "commerce_order_settlements" ADD CONSTRAINT "commerce_order_settlements_paymentId_core_payments_id_fkey" FOREIGN KEY ("paymentId") REFERENCES "core_payments"("id");--> statement-breakpoint
ALTER TABLE "commerce_order_settlements" ADD CONSTRAINT "commerce_order_settlements_orderId_commerce_orders_id_fkey" FOREIGN KEY ("orderId") REFERENCES "commerce_orders"("id");--> statement-breakpoint
ALTER TABLE "commerce_orders" ADD CONSTRAINT "commerce_orders_customerId_commerce_customers_id_fkey" FOREIGN KEY ("customerId") REFERENCES "commerce_customers"("id");--> statement-breakpoint
ALTER TABLE "commerce_refunds" ADD CONSTRAINT "commerce_refunds_refundId_core_payment_refunds_id_fkey" FOREIGN KEY ("refundId") REFERENCES "core_payment_refunds"("id");--> statement-breakpoint
ALTER TABLE "commerce_refunds" ADD CONSTRAINT "commerce_refunds_orderId_commerce_orders_id_fkey" FOREIGN KEY ("orderId") REFERENCES "commerce_orders"("id");