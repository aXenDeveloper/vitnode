import type { z } from "@hono/zod-openapi";

import type { RichTextDocument } from "@/content/rich-text/document";

/** One reaction, as `reactions: [Octane, Wraith: love]` writes it. */
export interface SetupReaction {
  by: string;
  /** A reaction code from the site's catalog, `like` unless the file names one. */
  reaction: string;
}

/** One comment with its replies, as `- Octane: text` writes it. */
export interface SetupComment {
  /** Plain Markdown, for {@link SetupSite.richText}. */
  body: string;
  /** A member's name; without one the administrator wrote it. */
  by?: string;
  reactions: SetupReaction[];
  replies: SetupComment[];
}

/** What {@link SetupKit.post} adds to a section's own keys. */
export interface SetupPost {
  /** A member's name; without one the administrator wrote it. */
  by?: string;
  comments: SetupComment[];
  reactions: SetupReaction[];
}

/**
 * Building blocks for a section's schema. They read the file's short forms,
 * word errors for the person who wrote it, and note every member a section
 * names, so those accounts exist before {@link SetupSection.run}.
 */
export interface SetupKit {
  /** A color: a preset name such as `blue`, or any CSS color. */
  color: z.ZodType<string>;
  /** An emoji, or a Phosphor icon name such as `trophy`. Resolves to the stored value. */
  icon: z.ZodType<string>;
  /** A list whose items each have their own `key`, since that is how a second run finds them. */
  list: <Item extends object>(
    item: z.ZodType<Item>,
    key: keyof Item & string,
  ) => z.ZodType<Item[]>;
  /** An object that refuses keys outside `shape` and lists the valid ones. */
  object: <Shape extends z.ZodRawShape>(
    shape: Shape,
  ) => z.ZodType<z.infer<z.ZodObject<Shape>>>;
  /** `object` plus `by`, `comments` and `reactions`, for anything members discuss. */
  post: <Shape extends z.ZodRawShape>(
    shape: Shape,
  ) => z.ZodType<SetupPost & z.infer<z.ZodObject<Shape>>>;
  /** Trimmed text. Numbers and booleans count as text, as YAML reads them without quotes. */
  text: (limits?: { max?: number; min?: number }) => z.ZodType<string>;
  /**
   * A file to upload, as a path relative to the setup file. Resolves to the
   * absolute path of a file that exists. Refused on a site without storage.
   */
  upload: z.ZodType<string>;
}

export interface SetupRequest {
  /** Sent as JSON. */
  body?: unknown;
  /** Sent as a form, for uploads. */
  form?: FormData;
  /** `GET` without a body or form, otherwise `POST`. */
  method?: "DELETE" | "GET" | "PATCH" | "POST" | "PUT";
  /** Whose API the path belongs to. Defaults to the section's plugin. */
  plugin?: string;
  /** What the request writes, named in the error when the API refuses. */
  what?: string;
}

/** One account's session with the site's API. */
export interface SetupClient {
  /**
   * Calls a route with the checks a browser request goes through. `path`
   * starts after the plugin id, e.g. `/content/topics`.
   *
   * @throws When the API refuses, with its answer.
   */
  send: <T = unknown>(path: string, request?: SetupRequest) => Promise<T>;
}

/** A record members can react to. */
export interface SetupTarget {
  /** The content type id, e.g. `forum.topic`. */
  contentTypeId: string;
  id: number;
}

/** Where the comments of one record live. */
export interface SetupDiscussion {
  comments: readonly SetupComment[];
  /** The comment content type's id, e.g. `forum.comment`. */
  contentTypeId: string;
  /** The record, as the comment's field that points at it: `{ topic: 4 }`. */
  on: Record<string, number>;
}

/** One item for {@link SetupSite.once}. */
export interface SetupItem {
  /** The id of an item the site has from before, which is then left as it is. */
  find?: () => Promise<number | undefined>;
  /**
   * What tells this item from every other of the plugin: its kind, the ids of
   * its parents and its name, e.g. `["topic", forumId, title]`.
   */
  key: readonly (null | number | string)[];
  /** What the report counts it as, e.g. `topic`. Left out, it isn't counted. */
  noun?: string;
  /** Creates it and resolves to its id. */
  write: () => Promise<number>;
}

/** The running site a section writes to, scoped to the section's plugin. */
export interface SetupSite {
  /** The administrator's AdminCP session, for `/admin/...` routes. */
  admin: SetupClient;
  /** A member's session on the site, or the administrator's without a name. */
  as: (member?: string) => Promise<SetupClient>;
  /** Every row of an AdminCP list, e.g. `/admin/content/topic`, over all its pages. */
  adminRows: <Row>(
    path: string,
    query?: Record<string, string>,
  ) => Promise<Row[]>;
  /** Writes the comments, their replies and reactions, each one once. */
  discuss: (discussion: SetupDiscussion) => Promise<void>;
  /** Lists a page for the report, e.g. `link("Forum", "/forum")`. */
  link: (label: string, path: string) => void;
  /** The site's default locale. */
  locale: string;
  /**
   * Writes one item of the file, once in the life of the site. A later run
   * gets its id back without asking the site, so what staff renamed, edited or
   * deleted stays that way. Resolves to `undefined`, with a line in the report,
   * when a later run can't add it: a closed topic, a deleted member.
   */
  once: (item: SetupItem) => Promise<number | undefined>;
  /**
   * Makes a post the site holds for approval public, as the administrator. Pass
   * what the write answered; anything already public is left alone.
   */
  publishHeld: (
    contentTypeId: string,
    written: {
      approval?: null | { status: string };
      id: number;
      status?: string;
    },
  ) => Promise<void>;
  /** Adds each reaction once, unless the member reacted to the record already. */
  react: (
    target: SetupTarget,
    reactions: readonly SetupReaction[],
  ) => Promise<void>;
  /** Markdown as the document the editor stores. */
  richText: (markdown: string) => RichTextDocument;
  /** The ids of the roles with these names; `staff` is every staff role. */
  roleIds: (names: readonly string[]) => Promise<number[]>;
  /** A member's id, or the administrator's without a name. */
  userId: (member?: string) => number;
}

/** One top-level key of the setup file, and how to write what it describes. */
export interface SetupSection<Value = unknown> {
  /** One line, shown where the valid keys are listed. */
  description: string;
  /** A short valid value as YAML, printed by `vitnode setup --example`. */
  example: string;
  /** The top-level key, e.g. `forum`. */
  key: string;
  /**
   * Writes the section. It runs again whenever the file changes, so write every
   * item through {@link SetupSite.once}.
   */
  run: (site: SetupSite, value: Value) => Promise<void>;
  /** Checks the section before anything is written. */
  schema: (kit: SetupKit) => z.ZodType<Value>;
}

/**
 * Adds a section to the file `vitnode setup` reads. Default-export it from the
 * plugin's `src/setup.ts`; the command finds it in every registered plugin.
 *
 * @example
 * ```ts
 * import { defineSetup } from "@vitnode/api/setup";
 * import { z } from "zod";
 *
 * export default defineSetup({
 *   key: "faq",
 *   description: "Questions and answers",
 *   example: "faq:\n  - question: Do you ship?\n    answer: Yes, worldwide.",
 *   schema: kit =>
 *     z.array(kit.object({ answer: kit.text(), question: kit.text() })),
 *   run: async (site, questions) => {
 *     for (const { answer, question } of questions) {
 *       await site.once({
 *         key: ["question", question],
 *         noun: "question",
 *         write: async () => {
 *           const { id } = await site.admin.send<{ id: number }>(
 *             "/admin/questions",
 *             { body: { answer, question } },
 *           );
 *
 *           return id;
 *         },
 *       });
 *     }
 *   },
 * });
 * ```
 */
export const defineSetup = <Value>(
  section: SetupSection<Value>,
): SetupSection<Value> => section;
