CREATE TABLE "marketplace_connect" (
	"sellerId" integer PRIMARY KEY,
	"providerId" text NOT NULL,
	"creationKey" uuid DEFAULT gen_random_uuid() NOT NULL UNIQUE,
	"accountId" text,
	"chargesEnabled" boolean DEFAULT false NOT NULL,
	"payoutsEnabled" boolean DEFAULT false NOT NULL,
	"detailsSubmitted" boolean DEFAULT false NOT NULL,
	"transfersActive" boolean DEFAULT false NOT NULL,
	"checkedAt" timestamp with time zone,
	CONSTRAINT "marketplace_connect_providerId_accountId_unique" UNIQUE("providerId","accountId")
);
--> statement-breakpoint
ALTER TABLE "marketplace_connect" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "marketplace_commissions" (
	"id" serial PRIMARY KEY,
	"sellerId" integer UNIQUE NULLS NOT DISTINCT,
	"bps" integer NOT NULL,
	CONSTRAINT "marketplace_fee_range" CHECK ("bps" between 0 and 10000)
);
--> statement-breakpoint
ALTER TABLE "marketplace_commissions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "marketplace_disputes" (
	"id" serial PRIMARY KEY,
	"orderId" uuid NOT NULL UNIQUE,
	"status" text DEFAULT 'open' NOT NULL,
	"reason" text NOT NULL,
	"reply" text DEFAULT '' NOT NULL,
	"resolution" text DEFAULT '' NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"resolvedAt" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "marketplace_disputes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "marketplace_payouts" (
	"id" serial PRIMARY KEY,
	"sellerId" integer NOT NULL,
	"requestedBy" integer,
	"key" uuid NOT NULL,
	"currency" text NOT NULL,
	"amount" integer NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"reference" text DEFAULT '' NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"processedAt" timestamp with time zone,
	CONSTRAINT "marketplace_payouts_sellerId_key_unique" UNIQUE("sellerId","key"),
	CONSTRAINT "marketplace_positive_payout" CHECK ("amount">0)
);
--> statement-breakpoint
ALTER TABLE "marketplace_payouts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "marketplace_splits" (
	"orderId" uuid PRIMARY KEY,
	"sellerId" integer NOT NULL,
	"bps" integer NOT NULL,
	"fee" integer NOT NULL,
	"providerId" text,
	"accountId" text,
	CONSTRAINT "marketplace_split_range" CHECK ("bps" between 0 and 10000 and "fee" >= 0)
);
--> statement-breakpoint
ALTER TABLE "marketplace_splits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "marketplace_listings" (
	"id" serial PRIMARY KEY,
	"sellerId" integer NOT NULL,
	"productId" integer UNIQUE,
	"source" text UNIQUE,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"category" text NOT NULL,
	"amount" integer NOT NULL,
	"currency" text DEFAULT 'PLN' NOT NULL,
	"days" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"fileId" integer UNIQUE,
	"fileName" text,
	"version" text,
	"changelog" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "marketplace_listings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "marketplace_members" (
	"sellerId" integer,
	"userId" integer,
	"role" text NOT NULL,
	CONSTRAINT "marketplace_members_pkey" PRIMARY KEY("sellerId","userId")
);
--> statement-breakpoint
ALTER TABLE "marketplace_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "marketplace_sellers" (
	"id" serial PRIMARY KEY,
	"ownerId" integer UNIQUE,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "marketplace_sellers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core_payments" ADD COLUMN "destination" jsonb;--> statement-breakpoint
ALTER TABLE "commerce_products" ADD COLUMN "marketplaceSellerId" integer;--> statement-breakpoint
CREATE UNIQUE INDEX "marketplace_paid_reference_unique" ON "marketplace_payouts" ("reference") WHERE "status"='paid';--> statement-breakpoint
CREATE INDEX "marketplace_splits_seller_idx" ON "marketplace_splits" ("sellerId");--> statement-breakpoint
CREATE INDEX "marketplace_listings_seller_idx" ON "marketplace_listings" ("sellerId","id");--> statement-breakpoint
CREATE INDEX "marketplace_listings_status_idx" ON "marketplace_listings" ("status","id");--> statement-breakpoint
CREATE INDEX "marketplace_members_user_idx" ON "marketplace_members" ("userId");--> statement-breakpoint
CREATE INDEX "marketplace_seller_status_idx" ON "marketplace_sellers" ("status","id");--> statement-breakpoint
ALTER TABLE "marketplace_connect" ADD CONSTRAINT "marketplace_connect_sellerId_marketplace_sellers_id_fkey" FOREIGN KEY ("sellerId") REFERENCES "marketplace_sellers"("id");--> statement-breakpoint
ALTER TABLE "marketplace_commissions" ADD CONSTRAINT "marketplace_commissions_sellerId_marketplace_sellers_id_fkey" FOREIGN KEY ("sellerId") REFERENCES "marketplace_sellers"("id");--> statement-breakpoint
ALTER TABLE "marketplace_disputes" ADD CONSTRAINT "marketplace_disputes_orderId_marketplace_splits_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "marketplace_splits"("orderId");--> statement-breakpoint
ALTER TABLE "marketplace_payouts" ADD CONSTRAINT "marketplace_payouts_sellerId_marketplace_sellers_id_fkey" FOREIGN KEY ("sellerId") REFERENCES "marketplace_sellers"("id");--> statement-breakpoint
ALTER TABLE "marketplace_payouts" ADD CONSTRAINT "marketplace_payouts_requestedBy_core_users_id_fkey" FOREIGN KEY ("requestedBy") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "marketplace_splits" ADD CONSTRAINT "marketplace_splits_orderId_commerce_orders_id_fkey" FOREIGN KEY ("orderId") REFERENCES "commerce_orders"("id");--> statement-breakpoint
ALTER TABLE "marketplace_splits" ADD CONSTRAINT "marketplace_splits_sellerId_marketplace_sellers_id_fkey" FOREIGN KEY ("sellerId") REFERENCES "marketplace_sellers"("id");--> statement-breakpoint
ALTER TABLE "marketplace_listings" ADD CONSTRAINT "marketplace_listings_sellerId_marketplace_sellers_id_fkey" FOREIGN KEY ("sellerId") REFERENCES "marketplace_sellers"("id");--> statement-breakpoint
ALTER TABLE "marketplace_listings" ADD CONSTRAINT "marketplace_listings_productId_commerce_products_id_fkey" FOREIGN KEY ("productId") REFERENCES "commerce_products"("id");--> statement-breakpoint
ALTER TABLE "marketplace_listings" ADD CONSTRAINT "marketplace_listings_fileId_core_files_id_fkey" FOREIGN KEY ("fileId") REFERENCES "core_files"("id");--> statement-breakpoint
ALTER TABLE "marketplace_members" ADD CONSTRAINT "marketplace_members_sellerId_marketplace_sellers_id_fkey" FOREIGN KEY ("sellerId") REFERENCES "marketplace_sellers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "marketplace_members" ADD CONSTRAINT "marketplace_members_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "marketplace_sellers" ADD CONSTRAINT "marketplace_sellers_ownerId_core_users_id_fkey" FOREIGN KEY ("ownerId") REFERENCES "core_users"("id") ON DELETE SET NULL;