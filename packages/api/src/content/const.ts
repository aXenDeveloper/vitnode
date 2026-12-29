export const CONTENT_SYSTEM_FIELDS = ["id", "createdAt", "updatedAt"] as const;

export const CONTENT_PUBLICATION_FIELDS = ["status", "publishedAt"] as const;

export const CONTENT_EDITORIAL_FIELDS = ["version"] as const;

export const CONTENT_VISIBILITY_FIELDS = ["hiddenAt", "hiddenBy"] as const;

export const CONTENT_THREAD_FIELDS = ["deletedAt", "deletedBy"] as const;

/** The columns `close: true` adds: when the record was closed, and by whom. */
export const CONTENT_CLOSE_FIELDS = ["closedAt", "closedBy"] as const;

export const CONTENT_CLOSE_ACTIONS = ["close", "reopen"] as const;

/**
 * The tombstone columns `trash` adds: when the record went to the Recycle Bin,
 * who moved it there, when the retention worker may purge it, and the
 * operation id a stale purge job is checked against.
 */
export const CONTENT_TRASH_FIELDS = [
  "trashedAt",
  "trashedBy",
  "trashExpiresAt",
  "trashOperationId",
] as const;

/** Days a trashed record is kept when `trash: true` names no retention. */
export const CONTENT_TRASH_DEFAULT_RETENTION_DAYS = 30;

/** The shortest and longest retention `trash.retentionDays` accepts. */
export const CONTENT_TRASH_RETENTION_DAYS_RANGE = { max: 365, min: 1 } as const;

/** Longest reason a member of staff may leave when moving a record to the bin. */
export const CONTENT_TRASH_REASON_MAX_LENGTH = 500;

/** Most records one Recycle Bin restore or purge request may name. */
export const CONTENT_TRASH_BATCH_LIMIT = 50;

export const CONTENT_HIDDEN_REASON_MAX_LENGTH = 500;

export const CONTENT_VISIBILITY_ACTIONS = ["hide", "unhide"] as const;

export const CONTENT_VISIBILITY_FILTERS = ["hidden", "visible"] as const;

export const CONTENT_ID_STRATEGIES = ["serial", "uuid", "bigint"] as const;

export const CONTENT_DEFAULT_ID_STRATEGY = "serial";

export const CONTENT_ID_KEY_LENGTH = 64;

export const CONTENT_TRANSLATION_SYSTEM_FIELDS = [
  "itemId",
  "languageId",
  "version",
  "createdAt",
  "updatedAt",
] as const;

export const CONTENT_TRANSLATION_PUBLICATION_FIELDS = [
  "status",
  "publishedAt",
] as const;

export const CONTENT_PUBLICATION_STATUSES = ["draft", "published"] as const;

const publicationStatuses: ReadonlySet<string> = new Set(
  CONTENT_PUBLICATION_STATUSES,
);

export const isContentPublicationStatus = (
  value: unknown,
): value is (typeof CONTENT_PUBLICATION_STATUSES)[number] =>
  typeof value === "string" && publicationStatuses.has(value);

export const CONTENT_PUBLICATION_STATUS_LENGTH = 32;

export const CONTENT_FILTERABLE_FIELD_KINDS = [
  "boolean",
  "container",
  "enum",
  "number",
  "relation",
  "slug",
  "text",
  "user",
] as const;

const filterableFieldKinds: ReadonlySet<string> = new Set(
  CONTENT_FILTERABLE_FIELD_KINDS,
);

export const isFilterableFieldKind = (kind: string): boolean =>
  filterableFieldKinds.has(kind);

export const RESERVED_FILTER_KEYS = [
  "cursor",
  "first",
  "last",
  "order",
  "orderBy",
  "search",
] as const;

/** `plugin.entity`, e.g. `example.article`. */
export const CONTENT_ID_PATTERN = /^[a-z0-9]+(?:\.[a-z0-9-]+)+$/;

/** Postgres identifier: snake_case, starts with a letter. */
export const CONTENT_TABLE_NAME_PATTERN = /^[a-z][a-z0-9_]*$/;

/** camelCase, matching the `camelCase.table` factory every VitNode table uses. */
export const CONTENT_FIELD_NAME_PATTERN = /^[a-z][a-zA-Z0-9]*$/;

/** Explicit index names follow the same snake_case rule as table names. */
export const CONTENT_INDEX_NAME_PATTERN = CONTENT_TABLE_NAME_PATTERN;

/** Postgres silently truncates identifiers past this length. */
export const CONTENT_IDENTIFIER_MAX_LENGTH = 63;

/** Next rejects a cache tag longer than this. A slug alone can be 160. */
export const CONTENT_CACHE_TAG_MAX_LENGTH = 256;

export const CONTENT_TEXT_DEFAULT_LENGTH = 255;
export const CONTENT_ENUM_DEFAULT_LENGTH = 64;

export const CONTENT_SLUG_DEFAULT_LENGTH = 160;
/** Length of the random token `field.slug({ generated: true })` mints. */
export const CONTENT_GENERATED_SLUG_LENGTH = 10;

export const CONTENT_LOCALIZED_FIELD_KINDS = [
  "blocks",
  "richText",
  "slug",
  "text",
  "textarea",
] as const;

const localizedFieldKinds: ReadonlySet<string> = new Set(
  CONTENT_LOCALIZED_FIELD_KINDS,
);

export const isLocalizableFieldKind = (kind: string): boolean =>
  localizedFieldKinds.has(kind);

export const CONTENT_FILE_EXTENSION_PATTERN = /^\.[a-z0-9]+$/;

/** `type/subtype`, lowercased. Parameters (`; charset=`) are not a file type. */
export const CONTENT_FILE_MIME_PATTERN =
  /^[a-z0-9][a-z0-9!#$&^_+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/;

export const CONTENT_FILE_PLUGIN_SEPARATOR = "-";

export const CONTENT_FILE_COLLECTION_DEFAULT_MAX = 20;
export const CONTENT_FILE_COLLECTION_ABSOLUTE_MAX = 200;

export const CONTENT_FILE_CODES = {
  extension: "CONTENT_FILE_EXTENSION_NOT_ALLOWED",
  /** The role may view this content type but not write it. */
  forbidden: "CONTENT_FILE_FORBIDDEN",
  /** The bytes were unreadable - a truncated or corrupt image. */
  invalid: "CONTENT_FILE_INVALID",
  mimeType: "CONTENT_FILE_MIME_TYPE_NOT_ALLOWED",
  missing: "CONTENT_FILE_NOT_FOUND",
  size: "CONTENT_FILE_TOO_LARGE",

  storage: "CONTENT_FILE_STORAGE_UNAVAILABLE",
  /** The URL named a field this content type does not have, or that is not a file. */
  unknownField: "CONTENT_FILE_FIELD_UNKNOWN",

  unprocessable: "CONTENT_FILE_UNPROCESSABLE",
} as const;

/** Appended to the base table name to get the generated translation table. */
export const CONTENT_TRANSLATION_TABLE_SUFFIX = "_translations";

/** Appended to a user field's name to get its historical attribution's response key. */
export const CONTENT_ATTRIBUTION_SUFFIX = "Attribution";

/** Appended to the base table name to get the generated attributions table. */
export const CONTENT_ATTRIBUTIONS_TABLE_SUFFIX = "_attributions";

/** Appended to the base table name to get the generated file bindings table. */
export const CONTENT_FILE_BINDINGS_TABLE_SUFFIX = "_file_bindings";

/** The longest guest name an attribution keeps: as long as a member's name. */
export const CONTENT_ATTRIBUTION_NAME_MAX_LENGTH = 255;

/**
 * What a stored attribution says about a record with no account. `withdrawn`
 * is what removing one, or assigning an account, leaves behind, so a replayed
 * import can't restore it.
 */
export const CONTENT_ATTRIBUTION_STATES = [
  "anonymous",
  "deleted",
  "guest",
  "unknown",
  "withdrawn",
] as const;

/** Machine-readable reasons a provenance write was refused. */
export const CONTENT_PROVENANCE_CODES = {
  attributionInvalid: "CONTENT_PROVENANCE_ATTRIBUTION_INVALID",
  contentTypeUnknown: "CONTENT_PROVENANCE_CONTENT_TYPE_UNKNOWN",
  fieldUnsupported: "CONTENT_PROVENANCE_FIELD_UNSUPPORTED",
  fileMissing: "CONTENT_PROVENANCE_FILE_MISSING",
  fileNotPrivate: "CONTENT_PROVENANCE_FILE_NOT_PRIVATE",
  fileNotReferenced: "CONTENT_PROVENANCE_FILE_NOT_REFERENCED",
  idInvalid: "CONTENT_PROVENANCE_ID_INVALID",
  localeInvalid: "CONTENT_PROVENANCE_LOCALE_INVALID",
  privateStorageUnavailable: "CONTENT_PROVENANCE_PRIVATE_STORAGE_UNAVAILABLE",
  recordMissing: "CONTENT_PROVENANCE_RECORD_MISSING",
  translationMissing: "CONTENT_PROVENANCE_TRANSLATION_MISSING",
} as const;

/** Machine-readable reasons a historical create was refused. */
export const CONTENT_HISTORICAL_STATE_CODES = {
  dateInFuture: "CONTENT_HISTORICAL_STATE_DATE_IN_FUTURE",
  stateConflict: "CONTENT_HISTORICAL_STATE_CONFLICT",
  stateInvalid: "CONTENT_HISTORICAL_STATE_INVALID",
  unsupported: "CONTENT_HISTORICAL_STATE_UNSUPPORTED",
  userMissing: "CONTENT_HISTORICAL_STATE_USER_MISSING",
} as const;

/** Machine-readable reasons a historical correction was refused. */
export const CONTENT_HISTORICAL_UPDATE_CODES = {
  fieldProtected: "CONTENT_HISTORICAL_UPDATE_FIELD_PROTECTED",
  fileMissing: "CONTENT_HISTORICAL_UPDATE_FILE_MISSING",
  fileNotConfirmable: "CONTENT_HISTORICAL_UPDATE_FILE_NOT_CONFIRMABLE",
  requestContext: "CONTENT_HISTORICAL_UPDATE_REQUEST_CONTEXT",
  transactionRequired: "CONTENT_HISTORICAL_UPDATE_TRANSACTION_REQUIRED",
  unsupported: "CONTENT_HISTORICAL_UPDATE_UNSUPPORTED",
} as const;

/** What separates a container from its leaf in a canonical path: `seo.title`. */
export const CONTENT_PATH_SEPARATOR = ".";

export const CONTENT_ADVANCED_LEAF_KINDS = [
  "boolean",
  "dateTime",
  "enum",
  "number",
  "text",
  "textarea",
] as const;

export const CONTENT_REPEATABLE_DEFAULT_MAX = 100;
export const CONTENT_REPEATABLE_ABSOLUTE_MAX = 1000;

export const CONTENT_RELATION_COLLECTION_MAX = 500;

/** The first position of an ordered collection. Contiguous from here. */
export const CONTENT_COLLECTION_FIRST_POSITION = 0;

/** The columns every generated junction table carries. */
export const CONTENT_JUNCTION_SYSTEM_FIELDS = [
  "itemId",
  "relatedItemId",
  "position",
  "createdAt",
] as const;

export const CONTENT_REPEATABLE_SYSTEM_FIELDS = [
  "id",
  "itemId",
  "position",
  "createdAt",
  "updatedAt",
] as const;

/** Machine-readable reasons an advanced write was refused. */
export const CONTENT_ADVANCED_CODES = {
  duplicateTarget: "CONTENT_RELATION_DUPLICATE_TARGET",
  missingChild: "CONTENT_REPEATABLE_UNKNOWN_CHILD",
  missingTarget: "CONTENT_RELATION_MISSING_TARGET",
  notOrdered: "CONTENT_RELATION_NOT_ORDERED",
} as const;

export const CONTENT_LOCALIZATION_FALLBACKS = ["none", "default"] as const;

export const CONTENT_LOCALE_PATTERN = /^[a-z]{2,8}(?:[-_][a-z0-9]{2,8})*$/i;

/** `core_languages.code` is `varchar(32)`. */
export const CONTENT_LOCALE_MAX_LENGTH = 32;

export const CONTENT_DEFAULT_PAGE_SIZE = 10;
export const CONTENT_OPTIONS_LIMIT = 25;

export const CONTENT_PUBLIC_DEFAULT_PAGE_SIZE = 25;
/**
 * Set to `"true"` on a public `GET /{slug}` that returns a hidden record to
 * someone allowed to see it - its author or a moderator. Read it with
 * `res.headers.get(CONTENT_HIDDEN_HEADER)` to show a "hidden" notice.
 */
export const CONTENT_HIDDEN_HEADER = "X-Content-Hidden";

/** The most records one public list read returns, as `first` or `last`. */
export const CONTENT_PUBLIC_MAX_PAGE_SIZE = 50;

export const CONTENT_PUBLIC_PATH_PATTERN = /^[a-z][a-z0-9-]*$/;

export const CONTENT_PUBLIC_PATH_MAX_LENGTH = 64;

export const CONTENT_PUBLIC_RESERVED_PATHS = ["admin"] as const;

export const CONTENT_PUBLIC_EXPOSABLE_KINDS = [
  "blocks",
  "boolean",
  "container",
  "dateTime",
  "enum",
  // A file is exposed as its normalised descriptor, never as a `core_files.id`.
  // `user` stays absent: publishing a person is not a side effect of an article
  // having an author.
  "file",
  "number",
  "relation",
  "richText",
  "slug",
  "text",
  "textarea",
] as const;

export const CONTENT_PUBLIC_EXPOSABLE_COLUMNS = [
  "id",
  "createdAt",
  "updatedAt",
  "publishedAt",
  // Only on a content type with `close: true`.
  "closedAt",
] as const;

export const CONTENT_PUBLIC_ALWAYS_ORDERABLE = "publishedAt";

export const CONTENT_PUBLIC_WRITABLE_KINDS = [
  "boolean",
  "container",
  "dateTime",
  "enum",
  "number",
  "relation",
  "richText",
  "slug",
  "text",
  "textarea",
] as const;

/**
 * Issue codes the public write routes add next to Zod's own:
 * `edit_window_closed` and `moderators_only` come with a `403` from a
 * container's publishing policy, `not_writable` flags a field outside the
 * allowlist, `unavailable` a relation or container target the writer may not
 * use, `files_too_large` documents with too many bytes of files,
 * `too_many_tags` a tag beyond the limit, and `invalid_json` a body that is not
 * JSON.
 */
export const CONTENT_PUBLIC_WRITE_ISSUE_CODES = {
  /** The scope's access rules keep this member from reading, creating or replying there. */
  accessDenied: "access_denied",
  /**
   * A sanction sends this member's content to review, and this write cannot be
   * reviewed: another person has to publish it.
   */
  approvalRequired: "approval_required",
  /** The record the thread hangs off is closed to new comments and replies. */
  closed: "closed",
  editWindowClosed: "edit_window_closed",
  /** A word filter refused the text; `message` lists the words to remove. */
  filteredWord: "filtered_word",
  /**
   * The member's files in one document are larger together than their roles let
   * one post hold; `message` is that limit, such as `5 MB`.
   */
  filesTooLarge: "files_too_large",
  invalidJson: "invalid_json",
  moderatorsOnly: "moderators_only",
  /** Members below the trust threshold may not post links here yet. */
  newMemberLink: "new_member_link",
  notWritable: "not_writable",
  /** A sanction keeps this member from posting and from editing what they wrote. */
  postingRestricted: "posting_restricted",
  /** The record may not take another tag; `message` is the limit, such as `5`. */
  tooManyTags: "too_many_tags",
  unavailable: "unavailable",
} as const;

/**
 * The `code` of a refused public write: `CONTENT_INVALID_INPUT` (`400`),
 * `CONTENT_UNAUTHENTICATED` (`401`), `CONTENT_FORBIDDEN` (`403`),
 * `CONTENT_NOT_FOUND` (`404`) and `CONTENT_FILTERED` (`422`, the word filter
 * or the new-member link rules). Read the body with
 * `parseContentPublicWriteRejection`.
 */
export const CONTENT_PUBLIC_WRITE_CODES = {
  filtered: "CONTENT_FILTERED",
  forbidden: "CONTENT_FORBIDDEN",
  invalidInput: "CONTENT_INVALID_INPUT",
  notFound: "CONTENT_NOT_FOUND",
  unauthenticated: "CONTENT_UNAUTHENTICATED",
} as const;

export const CONTENT_SEARCH_TITLE_KINDS = ["text"] as const;

/** Field kinds `search.descriptionField` may name. */
export const CONTENT_SEARCH_DESCRIPTION_KINDS = [
  "richText",
  "text",
  "textarea",
] as const;

export const CONTENT_SEARCH_TEXT_KINDS = [
  "richText",
  "slug",
  "text",
  "textarea",
] as const;

/** The placeholder every `search.pathTemplate` must use. */
export const CONTENT_SEARCH_SLUG_PLACEHOLDER = "{slug}";

export const CONTENT_SEARCH_LOCALE_PLACEHOLDER = "{locale}";

export const CONTENT_SEARCH_ITEM_TYPE_MAX_LENGTH = 100;

export const CONTENT_SEARCH_PATH_MAX_LENGTH = 512;

export const CONTENT_REVISION_OPERATIONS = [
  "create",
  "delete",
  "hide",
  "publish",
  "restore",
  "unhide",
  "unpublish",
  "update",
] as const;

export const CONTENT_TRANSLATION_REVISION_OPERATIONS = [
  "create",
  "delete",
  "publish",
  "restore",
  "unpublish",
  "update",
] as const;

export const CONTENT_ACTOR_TYPES = ["api", "staff", "system"] as const;

/** The envelope `snapshot` is stored in, so a future shape change is visible. */
export const CONTENT_REVISION_SNAPSHOT_VERSION = 1;

export const CONTENT_REVISION_DEFAULT_RETENTION = 50;
export const CONTENT_REVISION_MIN_RETENTION = 1;
export const CONTENT_REVISION_MAX_RETENTION = 500;

export const CONTENT_PREVIEW_DEFAULT_TTL_MINUTES = 15;
export const CONTENT_PREVIEW_MIN_TTL_MINUTES = 1;
export const CONTENT_PREVIEW_MAX_TTL_MINUTES = 1440;

/** The only placeholder `editorial.preview.pathTemplate` may use. */
export const CONTENT_PREVIEW_TOKEN_PLACEHOLDER = "{token}";

export const CONTENT_PREVIEW_QUERY_PARAM = "preview";

export const CONTENT_PREVIEW_TOKEN_VERSION = 1;

export const CONTENT_PREVIEW_PATH_MAX_LENGTH = 512;

/** What a schedule does when it fires. */
export const CONTENT_SCHEDULE_ACTIONS = ["publish", "unpublish"] as const;

export const CONTENT_SCHEDULE_STATUSES = [
  "cancelled",
  "completed",
  "pending",
] as const;

export const CONTENT_SCHEDULE_PAST_TOLERANCE_MS = 120_000;

/** How long a completed or cancelled schedule is kept as an audit trail. */
export const CONTENT_SCHEDULE_RETENTION_DAYS = 30;

export const CONTENT_QUEUE_TASK_SCHEDULE = "content-schedule";

export const CONTENT_QUEUE_TASK_SCHEDULE_EFFECTS = "content-schedule-effects";

/** Processes the notification intents content operations store in their transactions. */
export const CONTENT_QUEUE_TASK_NOTIFICATIONS = "content-notifications";

/** Syncs a record's `@mentions` with its text after a committed write. */
export const CONTENT_QUEUE_TASK_MENTIONS = "content-mentions";

/** Finishes a dependent reindex too big for the request that started it. */
export const CONTENT_QUEUE_TASK_SEARCH_DEPENDENTS = "content-search-dependents";

/** Rebuilds what is derived from records written by `createHistorical`. */
export const CONTENT_QUEUE_TASK_HISTORICAL_MAINTENANCE =
  "content-historical-maintenance";

/** Machine-readable reasons a schedule was refused. */
export const CONTENT_SCHEDULE_CODES = {
  inPast: "CONTENT_SCHEDULE_IN_PAST",
  order: "CONTENT_SCHEDULE_ORDER",
  unsupported: "CONTENT_SCHEDULE_UNSUPPORTED",
} as const;

export const CONTENT_DELIVERY_TITLE_KINDS = ["text"] as const;

/** Field kinds `delivery.seo.descriptionField` may name. */
export const CONTENT_DELIVERY_DESCRIPTION_KINDS = [
  "richText",
  "text",
  "textarea",
] as const;

export const CONTENT_DELIVERY_NO_INDEX_KINDS = ["boolean"] as const;

export const CONTENT_SITEMAP_CHANGE_FREQUENCIES = [
  "always",
  "hourly",
  "daily",
  "weekly",
  "monthly",
  "yearly",
  "never",
] as const;

const sitemapChangeFrequencies: ReadonlySet<string> = new Set(
  CONTENT_SITEMAP_CHANGE_FREQUENCIES,
);

/** Whether a value is one of the seven sitemap `changefreq` values. */
export const isContentSitemapChangeFrequency = (
  value: unknown,
): value is (typeof CONTENT_SITEMAP_CHANGE_FREQUENCIES)[number] =>
  typeof value === "string" && sitemapChangeFrequencies.has(value);

export const CONTENT_SITEMAP_MAX_URLS = 50_000;

export const CONTENT_SITEMAP_DEFAULT_PAGE_SIZE = 1_000;

export const CONTENT_DELIVERY_REDIRECT_STATUS = 308;

export const CONTENT_DELIVERY_RESOLUTIONS = [
  "content",
  "not_found",
  "redirect",
] as const;

/** `core_content_slug_history.path` is `varchar(512)`. */
export const CONTENT_DELIVERY_PATH_MAX_LENGTH = 512;

/** Machine-readable reasons a delivery write or read was refused. */
export const CONTENT_DELIVERY_CODES = {
  invalidUrl: "CONTENT_DELIVERY_INVALID_URL",
  notEnabled: "CONTENT_DELIVERY_NOT_ENABLED",
  redirectConflict: "CONTENT_DELIVERY_REDIRECT_CONFLICT",
  slugReserved: "CONTENT_DELIVERY_SLUG_RESERVED",
} as const;

export const CONTENT_ADMIN_FORM_MODES = ["dialog", "sheet", "page"] as const;

export const CONTENT_ADMIN_CREATE_SEGMENT = "create";
export const CONTENT_ADMIN_EDIT_SEGMENT = "edit";

export const CONTENT_ADMIN_PATH_SEGMENT_PATTERN = /^[a-z][a-z0-9-]*$/;

export const coreAdminPathIssue = (
  adminPath: string,
  owner: string,
): null | string =>
  adminPath.split("/")[0] === "core"
    ? `AdminCP path "${adminPath}" starts with "core", which the AdminCP's own pages already use under /admin/core. Give ${owner} an \`admin.path\` that starts with something else, such as its plugin's name.`
    : null;

export const CONTENT_PERMISSIONS = {
  approve: "can_approve",
  close: "can_close",
  commentClosed: "can_comment_closed",
  create: "can_create",
  delete: "can_delete",
  edit: "can_edit",
  hide: "can_hide",
  move: "can_move",
  publish: "can_publish",
  restore: "can_restore",
  purgeTrashed: "can_purge_trashed",
  restoreTrashed: "can_restore_trashed",
  trash: "can_trash",
  view: "can_view",
} as const;

/** The `code` of a `409` from a content write. See `zodContentConflict`. */
export const CONTENT_CONFLICT_CODES = {
  /** The record is in the Recycle Bin: restore it before changing it. */
  trashed: "CONTENT_TRASHED",
  unique: "CONTENT_UNIQUE_CONFLICT",
  version: "CONTENT_VERSION_CONFLICT",
} as const;

export const CONTENT_TRANSLATION_CONFLICT_CODES = {
  defaultRequired: "CONTENT_DEFAULT_TRANSLATION_REQUIRED",
  exists: "CONTENT_TRANSLATION_EXISTS",
  languageDisabled: "CONTENT_LANGUAGE_DISABLED",
  unique: "CONTENT_TRANSLATION_UNIQUE_CONFLICT",
  version: "CONTENT_TRANSLATION_VERSION_CONFLICT",
} as const;

export const CONTENT_UNPROCESSABLE_CODES = {
  notRestorable: "CONTENT_REVISION_NOT_RESTORABLE",
} as const;

export const CONTENT_INVALID_INPUT_CODE = "CONTENT_INVALID_INPUT";

export const CONTENT_INPUT_ISSUE_CODES = {
  required: "required",
} as const;

export const CONTENT_DUPLICATE_CODES = {
  slugConflict: "CONTENT_DUPLICATE_SLUG_CONFLICT",
  uniqueRequired: "CONTENT_DUPLICATE_UNIQUE_REQUIRED",
} as const;

export const CONTENT_DUPLICATE_SLUG_CANDIDATES = 20;

export const CONTENT_DUPLICATE_SLUG_ATTEMPTS = 3;

export const CONTENT_DUPLICATE_SLUG_SUFFIX = "copy";

export const CONTENT_DUPLICATE_TITLE_SUFFIX = "(copy)";

export const CONTENT_DUPLICATE_TITLE_SUFFIX_KEY =
  "core.content.duplicate.title_suffix";

export const CONTENT_LIVE_MAX_UPDATE_BYTES = 2 * 1024 * 1024;
