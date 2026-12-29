CREATE TABLE "core_announcements" (
	"id" serial PRIMARY KEY,
	"title" jsonb DEFAULT '[]' NOT NULL,
	"body" jsonb DEFAULT '[]' NOT NULL,
	"ctaLabel" jsonb DEFAULT '[]' NOT NULL,
	"ctaHref" varchar(500),
	"tone" varchar(16) DEFAULT 'info' NOT NULL,
	"dismissible" boolean DEFAULT true NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"placement" varchar(16) DEFAULT 'site' NOT NULL,
	"audience" varchar(16) DEFAULT 'everyone' NOT NULL,
	"startsAt" timestamp with time zone,
	"endsAt" timestamp with time zone,
	"publishedAt" timestamp with time zone,
	"publishedById" integer,
	"pausedAt" timestamp with time zone,
	"archivedAt" timestamp with time zone,
	"contentRevision" integer DEFAULT 1 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"authorId" integer,
	"editorId" integer,
	"requestKey" varchar(64),
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_announcements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_announcements_dismissals" (
	"userId" integer,
	"announcementId" integer,
	"contentRevision" integer NOT NULL,
	"dismissedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_announcements_dismissals_pkey" PRIMARY KEY("userId","announcementId")
);
--> statement-breakpoint
ALTER TABLE "core_announcements_dismissals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_announcements_roles" (
	"announcementId" integer,
	"roleId" integer,
	CONSTRAINT "core_announcements_roles_pkey" PRIMARY KEY("announcementId","roleId")
);
--> statement-breakpoint
ALTER TABLE "core_announcements_roles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "core_announcements_targets" (
	"announcementId" integer,
	"family" varchar(64),
	"resourceId" varchar(64),
	"includeDescendants" boolean DEFAULT false NOT NULL,
	CONSTRAINT "core_announcements_targets_pkey" PRIMARY KEY("announcementId","family","resourceId")
);
--> statement-breakpoint
ALTER TABLE "core_announcements_targets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "core_announcements_active_idx" ON "core_announcements" ("placement","startsAt","endsAt") WHERE "publishedAt" is not null and "archivedAt" is null and "pausedAt" is null;--> statement-breakpoint
CREATE INDEX "core_announcements_updated_idx" ON "core_announcements" ("updatedAt","id");--> statement-breakpoint
CREATE INDEX "core_announcements_author_idx" ON "core_announcements" ("authorId");--> statement-breakpoint
CREATE UNIQUE INDEX "core_announcements_request_key_idx" ON "core_announcements" ("authorId","requestKey") WHERE "requestKey" is not null;--> statement-breakpoint
CREATE INDEX "core_announcements_dismissals_announcement_idx" ON "core_announcements_dismissals" ("announcementId");--> statement-breakpoint
CREATE INDEX "core_announcements_roles_role_idx" ON "core_announcements_roles" ("roleId");--> statement-breakpoint
CREATE INDEX "core_announcements_targets_resource_idx" ON "core_announcements_targets" ("family","resourceId");--> statement-breakpoint
ALTER TABLE "core_announcements" ADD CONSTRAINT "core_announcements_publishedById_core_users_id_fkey" FOREIGN KEY ("publishedById") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_announcements" ADD CONSTRAINT "core_announcements_authorId_core_users_id_fkey" FOREIGN KEY ("authorId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_announcements" ADD CONSTRAINT "core_announcements_editorId_core_users_id_fkey" FOREIGN KEY ("editorId") REFERENCES "core_users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "core_announcements_dismissals" ADD CONSTRAINT "core_announcements_dismissals_userId_core_users_id_fkey" FOREIGN KEY ("userId") REFERENCES "core_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_announcements_dismissals" ADD CONSTRAINT "core_announcements_dismissals_l7BOidmfVzB1_fkey" FOREIGN KEY ("announcementId") REFERENCES "core_announcements"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_announcements_roles" ADD CONSTRAINT "core_announcements_roles_jMNGWYHH0sIQ_fkey" FOREIGN KEY ("announcementId") REFERENCES "core_announcements"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_announcements_roles" ADD CONSTRAINT "core_announcements_roles_roleId_core_roles_id_fkey" FOREIGN KEY ("roleId") REFERENCES "core_roles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "core_announcements_targets" ADD CONSTRAINT "core_announcements_targets_CMewb1z7qFvf_fkey" FOREIGN KEY ("announcementId") REFERENCES "core_announcements"("id") ON DELETE CASCADE;