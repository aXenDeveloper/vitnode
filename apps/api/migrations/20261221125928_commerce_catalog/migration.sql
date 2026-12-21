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
ALTER TABLE "commerce_prices" ADD CONSTRAINT "commerce_prices_productId_commerce_products_id_fkey" FOREIGN KEY ("productId") REFERENCES "commerce_products"("id");--> statement-breakpoint
ALTER TABLE "commerce_products" ADD CONSTRAINT "commerce_products_storeId_commerce_store_id_fkey" FOREIGN KEY ("storeId") REFERENCES "commerce_store"("id");