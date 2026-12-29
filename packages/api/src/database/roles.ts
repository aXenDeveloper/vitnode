import { camelCase, index } from "drizzle-orm/pg-core";

import type { NewMemberLinkPolicy } from "@/lib/moderation/spam/const";
import type { EditorUploadKind } from "@/lib/shared/editor-uploads";

import { ROLE_DEFAULT_MAX_FOLLOWING } from "@/lib/member-follows/limits";
import { ROLE_DEFAULT_MAX_MENTIONS_PER_ITEM } from "@/lib/mentions/limits";

export const core_roles = camelCase.table.withRLS(
  "core_roles",
  t => ({
    id: t.serial().primaryKey(),
    createdAt: t.timestamp().notNull().defaultNow(),
    updatedAt: t
      .timestamp()
      .notNull()
      .$onUpdate(() => new Date()),
    protected: t.boolean().notNull().default(false),
    default: t.boolean().notNull().default(false),
    root: t.boolean().notNull().default(false),
    guest: t.boolean().notNull().default(false),
    color: t.varchar({ length: 50 }),
    prefix: t.varchar({ length: 64 }),
    /**
     * Whether this role lets its members upload files into editors at all. Off,
     * its `editorUploadKinds` and both limits below count for nothing.
     */
    allowUploadFiles: t.boolean().notNull().default(true),
    // Everything a member keeps in their uploads, in kB; null = unlimited.
    totalMaxStorage: t.integer(),
    // The files a member adds to one post, together, in kB; null = unlimited.
    maxStorageForSubmit: t.integer(),
    /**
     * What members of this role may upload into editors: `image`, `video`,
     * `attachment`. Every role of a member counts.
     */
    editorUploadKinds: t
      .varchar({ length: 16 })
      .$type<EditorUploadKind>()
      .array()
      .notNull()
      .default(["image"]),
    allowUploadAvatar: t.boolean().notNull().default(true),
    maxAvatarSize: t.integer().notNull().default(2048),
    allowUploadCover: t.boolean().notNull().default(true),
    maxCoverSize: t.integer().notNull().default(5120),
    allowEditPersonalInfo: t.boolean().notNull().default(true),
    /** Members of this role may delete their own account from their settings. */
    allowDeleteAccount: t.boolean().notNull().default(true),
    allowBrowseAnonymously: t.boolean().notNull().default(true),
    forceBrowseAnonymously: t.boolean().notNull().default(false),
    allowEditOwnContent: t.boolean().notNull().default(true),
    editOwnContentMinutes: t.integer(),
    allowDeleteOwnContent: t.boolean().notNull().default(false),
    allowHideOwnContent: t.boolean().notNull().default(false),
    allowCloseOwnContent: t.boolean().notNull().default(false),
    /**
     * Members of this role may schedule their own new records on content types
     * that allow it (`publicWrite.create.scheduling`), such as forum topics.
     * Never overrides access, approval or a ban.
     */
    allowScheduleOwnContent: t.boolean().notNull().default(false),
    allowReact: t.boolean().notNull().default(true),
    allowReactOwnContent: t.boolean().notNull().default(true),
    // Different reactions one member gives one item; null = unlimited.
    maxReactionsPerItem: t.integer().default(1),
    // Reactions per day over every reaction; null = unlimited.
    reactionsPerDay: t.integer(),
    /** Members of this role may `@mention` others and so notify them. */
    allowMentions: t.boolean().notNull().default(true),
    // Members one post of theirs notifies by mentions; null = unlimited.
    maxMentionsPerItem: t.integer().default(ROLE_DEFAULT_MAX_MENTIONS_PER_ITEM),
    // Members one member of this role may follow; null = unlimited.
    maxFollowing: t.integer().default(ROLE_DEFAULT_MAX_FOLLOWING),
    /** Posts with links from members below the trust threshold: allow | moderate | reject. */
    newMemberLinks: t
      .varchar({ length: 16 })
      .$type<NewMemberLinkPolicy>()
      .notNull()
      .default("moderate"),
    /**
     * Members of this role may suggest a tag the vocabulary lacks; it waits
     * for staff approval before anyone else sees it.
     */
    allowSuggestTags: t.boolean().notNull().default(false),
    /** The word filter leaves this role's posts, names and headlines alone. */
    bypassWordFilter: t.boolean().notNull().default(false),
    /** Members of this role must set up two-factor sign-in before they can go on. */
    requireMfa: t.boolean().notNull().default(false),
  }),
  t => [index("core_roles_updated_at_id_idx").on(t.updatedAt, t.id)],
);
