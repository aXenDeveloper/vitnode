CREATE TABLE "core_role_settings" (
	"roleId" integer,
	"pluginId" varchar(255),
	"key" varchar(100),
	"value" jsonb,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "core_role_settings_pkey" PRIMARY KEY("roleId","pluginId","key")
);
--> statement-breakpoint
ALTER TABLE "core_role_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core_role_settings" ADD CONSTRAINT "core_role_settings_roleId_core_roles_id_fkey" FOREIGN KEY ("roleId") REFERENCES "core_roles"("id") ON DELETE CASCADE;