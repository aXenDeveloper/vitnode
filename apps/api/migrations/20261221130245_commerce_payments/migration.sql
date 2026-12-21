CREATE TABLE "commerce_order_settlements" (
	"paymentId" uuid PRIMARY KEY,
	"orderId" uuid NOT NULL,
	"status" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "commerce_order_settlements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "commerce_orders" ADD COLUMN "providerId" text;--> statement-breakpoint
ALTER TABLE "commerce_orders" ADD COLUMN "providerType" text;--> statement-breakpoint
ALTER TABLE "commerce_order_settlements" ADD CONSTRAINT "commerce_order_settlements_paymentId_core_payments_id_fkey" FOREIGN KEY ("paymentId") REFERENCES "core_payments"("id");--> statement-breakpoint
ALTER TABLE "commerce_order_settlements" ADD CONSTRAINT "commerce_order_settlements_orderId_commerce_orders_id_fkey" FOREIGN KEY ("orderId") REFERENCES "commerce_orders"("id");