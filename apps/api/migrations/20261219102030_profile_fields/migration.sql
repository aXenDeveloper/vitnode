CREATE TABLE "core_profile_field_values" (
	"userId" integer,
	"fieldId" integer,
	"value" jsonb NOT NULL,
	"audience" varchar(16) NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_profile_field_values_pkey" PRIMARY KEY("userId","fieldId")
);
--> statement-breakpoint
ALTER TABLE "core_profile_field_values" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_profile_fields" (
	"id" serial PRIMARY KEY,
	"key" varchar(64) NOT NULL UNIQUE,
	"type" varchar(16) NOT NULL,
	"status" varchar(16) DEFAULT 'active' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"label" jsonb NOT NULL,
	"description" jsonb DEFAULT '[]' NOT NULL,
	"audience" varchar(16) DEFAULT 'owner' NOT NULL,
	"editableBy" varchar(16) DEFAULT 'member' NOT NULL,
	"required" boolean DEFAULT false NOT NULL,
	"roleIds" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"settings" jsonb DEFAULT '{}' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_profile_fields" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "core_profile_field_values_field_idx" ON "core_profile_field_values" ("fieldId");--> statement-breakpoint
CREATE INDEX "core_profile_fields_position_idx" ON "core_profile_fields" ("status","position");--> statement-breakpoint
ALTER TABLE "core_profile_field_values" ADD CONSTRAINT "core_profile_field_values_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_profile_field_values" ADD CONSTRAINT "core_profile_field_values_fieldId_core_profile_fields_id_fkey" FOREIGN KEY ("fieldId") REFERENCES "core_profile_fields"("id") ON DELETE CASCADE;