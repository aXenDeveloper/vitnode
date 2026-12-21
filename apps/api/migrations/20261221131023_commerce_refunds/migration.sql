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
CREATE TABLE "commerce_refunds" (
	"refundId" uuid PRIMARY KEY,
	"orderId" uuid NOT NULL,
	"correction" text DEFAULT 'pending' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "commerce_refunds" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE UNIQUE INDEX "core_refund_provider" ON "core_payment_refunds" ("paymentId","providerRefundId");--> statement-breakpoint
ALTER TABLE "core_payment_refunds" ADD CONSTRAINT "core_payment_refunds_paymentId_core_payments_id_fkey" FOREIGN KEY ("paymentId") REFERENCES "core_payments"("id");--> statement-breakpoint
ALTER TABLE "commerce_refunds" ADD CONSTRAINT "commerce_refunds_refundId_core_payment_refunds_id_fkey" FOREIGN KEY ("refundId") REFERENCES "core_payment_refunds"("id");--> statement-breakpoint
ALTER TABLE "commerce_refunds" ADD CONSTRAINT "commerce_refunds_orderId_commerce_orders_id_fkey" FOREIGN KEY ("orderId") REFERENCES "commerce_orders"("id");