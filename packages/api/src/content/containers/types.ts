import type { z } from "zod";

import type { ResolvedContentAccessScope } from "../access/policy";
import type {
  ContentBooleanField,
  ContentEnumField,
  ContentFieldValue,
  ContentNumberField,
  ContentTextareaField,
  ContentTextField,
  ContentValuesOf,
  Prettify,
} from "../types";
import type {
  CONTENT_CONTAINER_ERROR_CODES,
  CONTENT_CONTAINER_ORDERING_MODES,
} from "./const";
import type { ResolvedContentContainerPolicies } from "./policies";

export interface ContentContainerIconField<
  TRequired extends boolean = boolean,
  TNullable extends boolean = boolean,
> {
  description?: string;
  kind: "icon";
  localized: false;
  maxBytes: number;
  nullable: TNullable;
  required: TRequired;
}

export interface ContentContainerColorField<
  TRequired extends boolean = boolean,
  TNullable extends boolean = boolean,
> {
  description?: string;
  kind: "color";
  localized: false;
  nullable: TNullable;
  required: TRequired;
}

export type ContentContainerFieldDescriptor =
  | ContentBooleanField
  | ContentContainerColorField
  | ContentContainerIconField
  | ContentEnumField
  | ContentNumberField
  | (ContentTextareaField & {
      /** Store a localised rich text document as JSON. */ editor?: "document";
    })
  | ContentTextField;

export type ContentContainerFieldMap = Record<
  string,
  ContentContainerFieldDescriptor
>;

export type ContentContainerOrderingMode =
  (typeof CONTENT_CONTAINER_ORDERING_MODES)[number];

export type ContentContainerErrorCode =
  (typeof CONTENT_CONTAINER_ERROR_CODES)[number];

export interface ContentContainerHierarchyInput {
  /** Containers may nest under a parent. Defaults to `true`. */
  enabled?: boolean;
  /** Deepest nesting level. Defaults to 5; `1` without a hierarchy. */
  maxDepth?: number;
}

export interface ContentContainerLocalizationInput {
  /**
   * The locale the built-in `name` and `slug` columns, and the `localized: true`
   * fields' stored values, are written in. Every other language is a
   * translation that falls back to it.
   */
  defaultLocale: string;
}

export type ResolvedContentContainerLocalization =
  | { defaultLocale: null; enabled: false }
  | { defaultLocale: string; enabled: true };

export interface ContentContainerTranslation {
  metadata?: Record<string, unknown>;
  name?: string;
  slug?: string;
}

export type ContentContainerTranslations = Record<
  string,
  ContentContainerTranslation
>;

export interface ContentContainerOrderingInput {
  /** `"manual"` (default, drag to reorder) or `"alphabetical"`. */
  mode?: ContentContainerOrderingMode;
}

export interface ContentContainerPublicApiInput<
  TField extends string = string,
  TPath extends string = string,
> {
  /**
   * Metadata fields exposed publicly, besides the built-in columns (id,
   * parent, name, slug, position, timestamps). Defaults to none.
   */
  fields?: readonly TField[];
  /** The public module segment, e.g. `"forums"`. */
  path: TPath;
}

export interface ContentContainerAdminInput {
  /** Show the containers screen in the AdminCP sidebar. Defaults to `true`. */
  navigation?: boolean;
  /** The AdminCP path under `/admin/`. Defaults to the id with dots as slashes. */
  path?: string;
  /** Staff permission module. Defaults to the id in snake_case, e.g. `forum_forums`. */
  permissionModule?: string;
}

export interface ContentContainerDeliveryInput {
  /**
   * The public page that lists the collection, such as `"/forum"`. The
   * AdminCP links to it from the collection's screen. No parameters.
   */
  indexPath?: string;
  /**
   * The route of one container's public page, with exactly one `:slug`, such
   * as `"/forum/:slug"`. Without a locale: the install's i18n routing adds it.
   */
  path: string;
}

export interface ResolvedContentContainerPublicApi<
  TField extends string = string,
  TEnabled extends boolean = boolean,
  TPath extends string = string,
> {
  enabled: TEnabled;
  fields: TField[];
  path: TPath;
}

export interface ContentContainerSchemas {
  create: z.ZodObject<z.ZodRawShape>;
  metadata: z.ZodObject<z.ZodRawShape>;
  metadataPatch: z.ZodObject<z.ZodRawShape>;
  move: z.ZodObject<z.ZodRawShape>;
  publicRecord: z.ZodObject<z.ZodRawShape>;
  record: z.ZodObject<z.ZodRawShape>;
  update: z.ZodObject<z.ZodRawShape>;
}

/** A resolved container collection, returned by `defineContentContainer()`. */
export interface ContentContainerDefinition<
  TId extends string = string,
  TFields extends ContentContainerFieldMap = ContentContainerFieldMap,
  TPublicField extends string = string,
  TPublicEnabled extends boolean = boolean,
  TPublicPath extends string = string,
  TFollow extends boolean = boolean,
> {
  /** Per-container access rules, or the disabled default. */
  access: ResolvedContentAccessScope;
  admin: {
    navigation: { enabled: boolean };
    path: string;
    permissionModule: string;
  };
  /**
   * Where a container's public page lives, and the page listing them all
   * (`indexPath`, `""` when not set). Disabled: every path is `""`.
   */
  delivery: { enabled: boolean; indexPath: string; path: string };
  fields: TFields;
  /**
   * Members may follow a container to hear about records first published in
   * it (see the `containerPublication` notification preset). Follows are stored
   * under the container definition's `id`.
   */
  follow: { enabled: TFollow };
  hierarchy: { enabled: boolean; maxDepth: number };
  id: TId;
  kind: "contentContainer";
  localization: ResolvedContentContainerLocalization;
  ordering: { mode: ContentContainerOrderingMode };
  policies: ResolvedContentContainerPolicies;
  publicApi: ResolvedContentContainerPublicApi<
    TPublicField,
    TPublicEnabled,
    TPublicPath
  >;
  /** A non-localized URL field that turns the container into a link. */
  redirectField?: string;
  schemas: ContentContainerSchemas;
}

export type AnyContentContainerDefinition = ContentContainerDefinition;

type FieldsOf<TDefinition> = TDefinition extends {
  fields: infer TFields extends ContentContainerFieldMap;
}
  ? TFields
  : ContentContainerFieldMap;

type PublicFieldsOf<TDefinition> = TDefinition extends {
  publicApi: { fields: (infer TField extends string)[] };
}
  ? TField
  : never;

export type ContentContainerMetadata<TDefinition> = Prettify<{
  [K in keyof FieldsOf<TDefinition>]: ContentFieldValue<
    FieldsOf<TDefinition>[K]
  > | null;
}>;

export type ContentContainerMetadataInput<TDefinition> = ContentValuesOf<
  FieldsOf<TDefinition>
>;

export type ContentContainerPublicMetadata<TDefinition> = Prettify<
  Pick<
    ContentContainerMetadata<TDefinition>,
    keyof ContentContainerMetadata<TDefinition> & PublicFieldsOf<TDefinition>
  >
>;

interface ContentContainerColumns {
  depth: number;
  id: number;
  name: string;
  parentId: null | number;
  position: number;
  slug: string;
}

export type ContentContainerRecord<
  TDefinition = AnyContentContainerDefinition,
> = Prettify<
  ContentContainerColumns & {
    createdAt: Date;
    metadata: ContentContainerMetadata<TDefinition>;
    translations: ContentContainerTranslations;
    updatedAt: Date;
  }
>;

export type ContentContainerPublicRecord<
  TDefinition = AnyContentContainerDefinition,
> = Prettify<
  ContentContainerColumns & {
    metadata: ContentContainerPublicMetadata<TDefinition>;
  }
>;

export interface ContentContainerCreateInput<
  TDefinition = AnyContentContainerDefinition,
> {
  metadata?: ContentContainerMetadataInput<TDefinition>;
  name: string;
  parentId?: null | number;
  position?: number;
  slug?: string;
  translations?: ContentContainerTranslations;
}

export interface ContentContainerUpdateInput<
  TDefinition = AnyContentContainerDefinition,
> {
  metadata?: Partial<ContentContainerMetadataInput<TDefinition>>;
  name?: string;
  slug?: string;
  translations?: ContentContainerTranslations;
}

export interface ContentContainerMoveInput {
  parentId: null | number;
  position: number;
}

/**
 * What happens to the records filed directly in a container that is being
 * deleted: `move` re-files them in `targetId`, another container of the same
 * collection, in the same transaction as the delete; `delete` removes them one
 * by one first, with every effect a single AdminCP delete has. Records that
 * hang off them through a cascading relation, such as a topic's comments, go
 * with them.
 */
export type ContentContainerContentDisposal =
  | { action: "delete" }
  | { action: "move"; targetId: number };
