import { z } from "@hono/zod-openapi";
import { randomInt } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  type Document,
  isMap,
  isScalar,
  isSeq,
  LineCounter,
  parseDocument,
  visit,
} from "yaml";

import type { PermissionsStaffArgs } from "@/lib/permission-staff";

import { COLOR_PRESETS } from "@/lib/color-presets";
import { colorToHex } from "@/lib/colors";
import {
  isPhosphorIconName,
  isSingleEmoji,
  parseEmojiIcon,
  serializeEmojiIcon,
} from "@/lib/emoji-icon";
import { acceptsNewPassword, PASSWORD_MIN_LENGTH } from "@/lib/password-policy";
import {
  USER_EMAIL_MAX_LENGTH,
  USER_NAME_MAX_LENGTH,
  USER_NAME_PATTERN,
} from "@/modules/users/lib/credential-limits";

import type {
  SetupComment,
  SetupKit,
  SetupPost,
  SetupReaction,
  SetupSection,
} from "./define";
import type { ModeratorPermission } from "./permissions";

import { defaultEmail } from "./default-email";
import {
  moderatorPermissionName,
  resolveModeratorPermissions,
} from "./permissions";

export const DEFAULT_REACTION = "like";

const NAME_MIN_LENGTH = 3;
const ADMIN_NAME = "Admin";
/** `Octane: text` inside quotes. The name part follows the rules for names. */
const QUOTED_COMMENT = /^([\p{L}\p{N}][\p{L}\p{N} _.-]{2,31}): +(\S[\s\S]*)$/u;
const QUOTED_REACTION = /^([^:]+): *([a-z_]+)$/;
const TEXT_KEYS: readonly string[] = ["body", "text"];

export interface SetupAccount {
  email: string;
  name: string;
  password: string;
}

export interface SetupMember {
  email: string;
  /** Whether the file gives the address, or it is made from the name. */
  emailGiven: boolean;
  name: string;
  /** Without one the account has to exist on the site already. */
  password?: string;
}

export interface SetupModeratorRole {
  color?: string;
  members: string[];
  name: string;
  /** `all` unless `can` narrows it. */
  permissions: "all" | PermissionsStaffArgs[];
}

/** A section of the file, checked and ready to run. */
export interface SetupSectionPlan {
  pluginId: string;
  section: SetupSection;
  value: unknown;
}

/** One product, service, class or person on the home page. */
export interface SetupHomeItem {
  icon?: string;
  name: string;
  price?: string;
  text?: string;
}

/**
 * The home page as the file describes it. Matches `HomeContent` of
 * `@vitnode/core/tanstack/home`, which renders it.
 */
export interface SetupHome {
  heading?: string;
  icon?: string;
  sections?: Record<string, SetupHomeItem[] | string>;
  text?: string;
  visit?: {
    address?: string;
    email?: string;
    hours?: Record<string, string>;
    phone?: string;
  };
}

export interface SetupPlan {
  admin: SetupAccount;
  /** What the home page shows, when the file says so. */
  home?: SetupHome;
  members: SetupMember[];
  moderators: SetupModeratorRole[];
  /** What the site calls its plugins, by their id, such as "News". */
  names: Record<string, string>;
  /** What was read another way than written, one line each. */
  notes: string[];
  /** Every reaction code the file uses, checked against the site's catalog. */
  reactions: string[];
  sections: SetupSectionPlan[];
}

/** A section with the plugin it comes from. */
export interface InstalledSection {
  pluginId: string;
  section: SetupSection;
}

export interface ReadSetupOptions {
  /** Who wrote the starting rows of the app's features, by name. */
  authors?: readonly string[];
  /** Values for `${NAME}` passwords. */
  env: Readonly<Record<string, string | undefined>>;
  /** The file's absolute path, for the paths inside it. */
  file: string;
  /** The canonical name of an icon, or `undefined` when there is none. */
  iconName?: (name: string) => string | undefined;
  /** The name errors use for the file. */
  label: string;
  permissions: readonly ModeratorPermission[];
  sections: readonly InstalledSection[];
  source: string;
  /** Whether the site can store uploads. */
  storage: boolean;
}

/** Everything wrong with a setup file, one line per problem. */
export class SetupFileError extends Error {
  constructor(issues: readonly string[]) {
    super("The setup file has problems.");
    this.issues = issues;
    this.name = "SetupFileError";
  }
  readonly issues: readonly string[];
}

type Path = readonly PropertyKey[];

interface Issue {
  /** The key itself is wrong, not its value. */
  key?: string;
  message: string;
  path: Path;
}

/** Shown where a setup file names an icon that does not exist. */
const FALLBACK_ICON = "star";

/** The keys every site has, with what each takes. Plugins add their own. */
export const SETUP_BASE_KEYS = {
  home: "the home page and logo: { heading, text, icon, sections, visit }. sections by heading: text, or a list of { name, price, text, icon }. visit: { address, phone, email, hours: { Mon–Fri: 7:00–18:00 } }",
  names: "what the site calls a plugin: { blog: News }",
  admin:
    "{ name, email, password }: created on a new site, signed in on an existing one",
  password: "of every member without their own. ${NAME} reads the environment",
  members:
    "names, or { name, email, password }. Anybody who writes or reacts below is added without being listed",
  moderators:
    "role name: [members], or { members, can, color }. Every moderator permission unless can: [close, hide] narrows it",
} as const;

const FIRST_PARTY_SECTIONS: Readonly<Record<string, string>> = {
  blog: "@vitnode/blog",
  forum: "@vitnode/forum",
};

const text = ({
  max = 100_000,
  min = 1,
}: { max?: number; min?: number } = {}) =>
  z
    .preprocess(
      value =>
        typeof value === "number" || typeof value === "boolean"
          ? String(value)
          : value,
      z.string().trim().min(min).max(max),
    )
    .pipe(z.string());

const memberName = text({
  max: USER_NAME_MAX_LENGTH,
  min: NAME_MIN_LENGTH,
}).pipe(
  z.string().regex(USER_NAME_PATTERN, {
    error:
      "A name has letters, digits, single spaces and the characters . _ @ -",
  }),
);

const nameKey = (name: string): string => name.trim().toLowerCase();

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const listOf = (names: readonly string[]): string => names.join(", ");

const strictObject = <Shape extends z.ZodRawShape>(shape: Shape) =>
  z.strictObject(shape, {
    error: issue =>
      issue.code === "unrecognized_keys"
        ? `isn't a key here. Valid keys: ${listOf(Object.keys(shape))}`
        : undefined,
  });

const describeType = (expected: string): string =>
  ({
    array: "a list",
    boolean: "true or false",
    number: "a number",
    object: "a group of keys",
    record: "a group of keys",
    string: "text",
  })[expected] ?? expected;

/** Words Zod's own issues for somebody who wrote YAML, not JSON. */
const wordIssue = (issue: z.core.$ZodRawIssue): string | undefined => {
  if (issue.code === "invalid_type") {
    return issue.input === undefined || issue.input === null
      ? "is missing"
      : `should be ${describeType(issue.expected)}`;
  }
  if (issue.code === "too_small" && issue.origin === "string") {
    return issue.minimum === 1
      ? "is empty"
      : `needs at least ${String(issue.minimum)} characters`;
  }
  if (issue.code === "too_big" && issue.origin === "string") {
    return `can have at most ${String(issue.maximum)} characters`;
  }
  if (issue.code === "invalid_format" && issue.format === "email") {
    return "isn't an email address";
  }

  return undefined;
};

const pathText = (path: Path): string =>
  path.reduce<string>(
    (result, part) =>
      typeof part === "number"
        ? `${result}[${String(part)}]`
        : `${result}${result === "" ? "" : "."}${String(part)}`,
    "",
  );

/** A password nobody else has seen, for an error that asks for one. */
export const suggestPassword = (): string => {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789";
  const group = () =>
    Array.from({ length: 4 }, () => letters[randomInt(letters.length)]).join(
      "",
    );

  return [group(), group(), group()].join("-");
};

interface KitState {
  file: string;
  iconName?: (name: string) => string | undefined;
  /** Who the file says wrote or reacted to something, by {@link nameKey}. */
  names: Map<string, string>;
  notes: string[];
  reactions: Set<string>;
  storage: boolean;
}

const createKit = (state: KitState): SetupKit => {
  const author = memberName.transform(name => {
    state.names.set(nameKey(name), name);

    return name;
  });

  type Report = (message: string, path: Path) => void;

  const readName = (value: unknown, path: Path, report: Report): string => {
    const parsed = author.safeParse(value, { error: wordIssue });
    if (parsed.success) return parsed.data;
    report(
      `"${String(value)}" isn't a member's name: ${parsed.error.issues[0]?.message ?? "invalid"}`,
      path,
    );

    return "";
  };

  const readReactions = (
    value: unknown,
    path: Path,
    report: Report,
  ): SetupReaction[] => {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value)) {
      report("should be a list, like [Octane, Wraith: love]", path);

      return [];
    }

    const seen = new Set<string>();

    return value.flatMap((entry: unknown, index) => {
      const at = [...path, index];
      const quoted =
        typeof entry === "string" ? QUOTED_REACTION.exec(entry) : null;
      const pairs: [string, unknown][] = quoted
        ? [[quoted[1] ?? "", quoted[2]]]
        : isRecord(entry)
          ? Object.entries(entry)
          : [];
      if (isRecord(entry) && pairs.length !== 1) {
        report(
          'should be a name, or "Name: reaction" such as Wraith: love',
          at,
        );

        return [];
      }
      const [by, reaction] = pairs[0] ?? [entry, DEFAULT_REACTION];
      const name = readName(by, at, report);
      if (name === "") return [];
      if (typeof reaction !== "string" || reaction.trim() === "") {
        report("has no reaction after the name", at);

        return [];
      }
      if (seen.has(nameKey(name))) {
        report(`${name} can react once`, at);

        return [];
      }
      seen.add(nameKey(name));
      state.reactions.add(reaction.trim());

      return [{ by: name, reaction: reaction.trim() }];
    });
  };

  const refuseOwnReaction = (
    { by, reactions }: { by?: string; reactions: readonly SetupReaction[] },
    path: Path,
    report: Report,
  ) => {
    if (by === undefined) return;
    reactions.forEach((reaction, index) => {
      if (nameKey(reaction.by) === nameKey(by)) {
        report(`${by} can't react to their own post`, [
          ...path,
          "reactions",
          index,
        ]);
      }
    });
  };

  const readBody = (value: unknown, path: Path, report: Report): string => {
    const parsed = text().safeParse(value, { error: wordIssue });
    if (parsed.success) return parsed.data;
    report(parsed.error.issues[0]?.message ?? "isn't text", path);

    return "";
  };

  /** `"Octane: text"` means what `Octane: text` means: quotes change nothing. */
  const readSaid = (
    value: unknown,
    path: Path,
    report: Report,
  ): Pick<SetupComment, "body" | "by"> => {
    const body = readBody(value, path, report);
    const [, name, words] = QUOTED_COMMENT.exec(body) ?? [];
    if (name === undefined || words === undefined) return { body };

    return { body: words, by: readName(name, path, report) || undefined };
  };

  /** `Octane: text`, or the long form `{ by: Octane, text: … }`. */
  const readCommentText = (
    entry: Record<string, unknown>,
    path: Path,
    report: Report,
  ): Pick<SetupComment, "body" | "by"> => {
    const { by, ...rest } = entry;
    const keys = Object.keys(rest);
    const [name = ""] = keys;
    if (keys.length !== 1) {
      report(
        keys.length === 0
          ? 'has no text. Write it as "Name: text"'
          : `should be one "Name: text", next to replies and reactions. Found: ${listOf(keys)}`,
        path,
      );

      return { body: "" };
    }
    const words = rest[name];
    if (by !== undefined) {
      return {
        body: readBody(words, [...path, name], report),
        by: readName(by, [...path, "by"], report) || undefined,
      };
    }
    // `body: text` is the administrator's, like a plain line.
    if (TEXT_KEYS.includes(name)) {
      return readSaid(words, [...path, name], report);
    }

    return {
      body: readBody(words, [...path, name], report),
      by: readName(name, path, report) || undefined,
    };
  };

  const readComments = (
    value: unknown,
    path: Path,
    report: Report,
  ): SetupComment[] => {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value)) {
      report('should be a list of "Name: text"', path);

      return [];
    }

    return value.map((entry: unknown, index) => {
      const at = [...path, index];
      if (!isRecord(entry)) {
        return {
          ...readSaid(entry, at, report),
          reactions: [],
          replies: [],
        };
      }

      const { reactions, replies, ...rest } = entry;
      const common = {
        reactions: readReactions(reactions, [...at, "reactions"], report),
        replies: readComments(replies, [...at, "replies"], report),
      };
      const comment = { ...readCommentText(rest, at, report), ...common };
      refuseOwnReaction(comment, at, report);

      return comment;
    });
  };

  /** A schema for a hand-written reader, whose paths are relative to its value. */
  const read = <T>(
    reader: (value: unknown, path: Path, report: Report) => T,
  ): z.ZodType<T> =>
    z.unknown().transform((value, context) =>
      reader(value, [], (message, path) => {
        context.addIssue({ code: "custom", message, path: [...path] });
      }),
    );

  const post = <Shape extends z.ZodRawShape>(shape: Shape) =>
    strictObject({
      ...shape,
      by: author.optional(),
      comments: read(readComments).default([]),
      reactions: read(readReactions).default([]),
    }).superRefine((value, context) => {
      refuseOwnReaction(value as SetupPost, [], (message, path) => {
        context.addIssue({ code: "custom", message, path: [...path] });
      });
    }) as unknown as z.ZodType<SetupPost & z.infer<z.ZodObject<Shape>>>;

  return {
    color: text({ max: 64 }).transform((value, context) => {
      const preset = COLOR_PRESETS.find(
        ({ id, value: css }) =>
          css !== "" && id === value.toLowerCase().replace(/[\s-]+/g, "_"),
      );
      if (preset) return preset.value;
      if (colorToHex(value) !== undefined) return value;
      context.addIssue({
        code: "custom",
        message: `"${value}" isn't a color. Use a quoted CSS color such as "#22c55e", or one of: ${listOf(
          COLOR_PRESETS.filter(({ value: css }) => css !== "").map(
            ({ id }) => id,
          ),
        )}`,
      });

      return z.NEVER;
    }),
    icon: text({ max: 64 }).transform((value, context) => {
      if (isSingleEmoji(value)) return `emoji:${value}`;
      const parsed =
        parseEmojiIcon(value) ??
        (isPhosphorIconName(value)
          ? parseEmojiIcon(`icon:${value}`)
          : undefined);
      const known =
        parsed?.type !== "icon" ||
        state.iconName === undefined ||
        state.iconName(parsed.value) !== undefined;
      if (parsed && known) return serializeEmojiIcon(parsed);
      // A wrong name is no reason to write nothing at all.
      if (parsed) {
        state.notes.push(
          `There is no icon "${value}" on https://phosphoricons.com. Used "${FALLBACK_ICON}".`,
        );

        return `icon:${FALLBACK_ICON}`;
      }
      context.addIssue({
        code: "custom",
        message: `"${value}" isn't an icon. Use an emoji, or a name from https://phosphoricons.com such as trophy, megaphone or chats`,
      });

      return z.NEVER;
    }),
    list: (item, key) =>
      z.array(item).superRefine((items, context) => {
        const seen = new Set<string>();
        items.forEach((entry, index) => {
          const value = String(entry[key]);
          if (seen.has(nameKey(value))) {
            context.addIssue({
              code: "custom",
              message: `"${value}" is in this list twice`,
              path: [index, key],
            });
          }
          seen.add(nameKey(value));
        });
      }),
    object: strictObject,
    post,
    text,
    upload: text({ max: 4096 }).transform((value, context) => {
      if (!state.storage) {
        context.addIssue({
          code: "custom",
          message:
            'needs file storage, and this site has none. Set storage: { adapter: LocalStorageAdapter({ directory: "storage/uploads", serveStatic }) } in src/vitnode.api.config.ts, with LocalStorageAdapter from @vitnode/api/adapters/storage/local and serveStatic from @hono/node-server/serve-static, or leave it out',
        });

        return z.NEVER;
      }
      const path = resolve(dirname(state.file), value);
      if (existsSync(path) && statSync(path).isFile()) return path;
      context.addIssue({
        code: "custom",
        message: `there is no file at ${path}. The path is relative to the setup file`,
      });

      return z.NEVER;
    }),
  };
};

/**
 * An icon as the home page takes it: the emoji, or the name the icon set itself
 * uses, so that one icon under two names is seen as the same.
 */
const homeIcon = (
  kit: SetupKit,
  iconName: ReadSetupOptions["iconName"],
): z.ZodType<string> =>
  kit.icon.transform(value => {
    const icon = parseEmojiIcon(value);
    if (icon?.type !== "icon") return icon?.value ?? value;

    return iconName?.(icon.value) ?? icon.value;
  });

/** Text, or a list of items. Each keeps its own errors, unlike a union. */
const homeSection = (
  kit: SetupKit,
  icon: z.ZodType<string>,
): z.ZodType<SetupHomeItem[] | string> => {
  const items = kit.list(
    strictObject({
      icon: icon.optional(),
      name: kit.text({ max: 120 }),
      price: kit.text({ max: 60 }).optional(),
      text: kit.text({ max: 500 }).optional(),
    }),
    "name",
  );

  return z.unknown().transform((value, context) => {
    const parsed = Array.isArray(value)
      ? items.safeParse(
          value.map((item: unknown) =>
            isRecord(item) ? item : { name: item },
          ),
          { error: wordIssue },
        )
      : text({ max: 5000 }).safeParse(value, { error: wordIssue });
    if (parsed.success) return parsed.data;
    parsed.error.issues.forEach(issue => {
      context.addIssue({
        code: "custom",
        message:
          issue.code === "unrecognized_keys"
            ? `${listOf(issue.keys)} ${issue.message}`
            : issue.message,
        path: [...issue.path],
      });
    });

    return z.NEVER;
  });
};

const homeSchema = (
  kit: SetupKit,
  icon: z.ZodType<string>,
): z.ZodType<SetupHome> =>
  strictObject({
    heading: kit.text({ max: 120 }).optional(),
    icon: icon.optional(),
    sections: z.record(text({ max: 120 }), homeSection(kit, icon)).optional(),
    text: kit.text({ max: 500 }).optional(),
    visit: strictObject({
      address: kit.text({ max: 300 }).optional(),
      email: kit.text({ max: 255 }).pipe(z.email()).optional(),
      hours: z.record(text({ max: 60 }), text({ max: 120 })).optional(),
      phone: kit.text({ max: 60 }).optional(),
    }).optional(),
  });

/** Short ways to say `pinned: true` in YAML, which are no part of a text. */
const SWITCHES: ReadonlySet<unknown> = new Set(["locked", "pinned"]);

const COMMENT_KEYS: ReadonlySet<unknown> = new Set(["comments", "replies"]);

/** The plain text from the start of one scalar to the end of another. */
const joinScalars = (first: unknown, last: unknown, source: string) => {
  if (
    !isScalar(first) ||
    !isScalar(last) ||
    first.type !== "PLAIN" ||
    last.type !== "PLAIN" ||
    !first.range ||
    !last.range ||
    first.value === null
  ) {
    return false;
  }
  const [start] = first.range;
  first.value = source.slice(start, last.range[1]);
  first.range = [start, last.range[1], last.range[2]];

  return true;
};

/**
 * In `{ text: Wheat, rye and time }` and `[Leo: Well, yes]` YAML ends the text
 * at the comma. What follows is a key without a value, which no key here goes
 * without, or a comment nobody is named for: it belongs to the text.
 */
const joinCutText = (document: Document, source: string) => {
  visit(document, {
    Map: (_, map) => {
      if (!map.flow) return;
      let text: unknown;
      map.items = map.items.filter(({ key, value }) => {
        if (
          value === null &&
          isScalar(key) &&
          !SWITCHES.has(key.value) &&
          joinScalars(text, key, source)
        ) {
          return false;
        }
        text = value;

        return true;
      });
    },
    Pair: (_, { key, value }) => {
      if (
        !isScalar(key) ||
        !COMMENT_KEYS.has(key.value) ||
        !isSeq(value) ||
        !value.flow
      ) {
        return;
      }
      let text: unknown;
      let isOpen = false;
      value.items = value.items.filter(item => {
        if (
          isScalar(item) &&
          (/^[^\p{Lu}]/u.test(String(item.value)) ||
            // "Ann: Hi, Ann here": every other comment has its writer.
            (isOpen &&
              !/[.!?]$/.test(String(isScalar(text) ? text.value : ".")))) &&
          joinScalars(text, item, source)
        ) {
          return false;
        }
        isOpen = isMap(item);
        text = isMap(item) ? item.items.at(-1)?.value : item;

        return true;
      });
    },
  });
};

const NO_KEYS: Readonly<Record<string, unknown>> = {};

/**
 * Reads a setup file and checks all of it, without touching the site.
 *
 * @throws SetupFileError With every problem, each with its line and path.
 */
export const readSetupFile = ({
  authors = [],
  env,
  file,
  iconName,
  label,
  permissions,
  sections,
  source,
  storage,
}: ReadSetupOptions): SetupPlan => {
  const lines = new LineCounter();
  const document = parseDocument(source, { lineCounter: lines });
  if (document.errors.length > 0) {
    throw new SetupFileError(
      document.errors.map(error => {
        const line = error.linePos?.[0].line;
        const [message = "isn't valid YAML"] =
          error.message.split(/ at line \d+/);

        return `${label}${line === undefined ? "" : `:${String(line)}`} ${message}${
          /nested mapping|implicit key/i.test(message)
            ? '. Put text that contains ": " in quotes, or after a | on its own lines'
            : ""
        }`;
      }),
    );
  }

  const issues: Issue[] = [];
  const report = (message: string, path: Path, key?: string) => {
    issues.push({ message, path, ...(key === undefined ? {} : { key }) });
  };
  const offsetOf = ({ key, path }: Issue): number | undefined => {
    // Yaml has no node for a missing value: point at the closest parent.
    for (let length = path.length; length >= 0; length--) {
      const node =
        length === 0
          ? document.contents
          : document.getIn(path.slice(0, length), true);
      const named = length === path.length ? key : path[length];
      if (isMap(node) && named !== undefined) {
        const pair = node.items.find(
          item => isScalar(item.key) && item.key.value === named,
        );
        if (isScalar(pair?.key)) return pair.key.range?.[0];
      }
      const range = (node as null | undefined | { range?: number[] })?.range;
      if (range) return range[0];
    }

    return undefined;
  };
  const check = <T>(
    schema: z.ZodType<T>,
    value: unknown,
    path: Path,
  ): T | undefined => {
    const parsed = schema.safeParse(value, { error: wordIssue });
    if (parsed.success) return parsed.data;
    for (const issue of parsed.error.issues) {
      const at = [...path, ...issue.path];
      if (issue.code === "unrecognized_keys") {
        issue.keys.forEach(key => {
          report(issue.message, at, key);
        });
      } else report(issue.message, at);
    }

    return undefined;
  };

  joinCutText(document, source);
  const contents: unknown = document.toJS();
  if (!isRecord(contents)) {
    report("The file has no keys. vitnode setup --example prints one", []);
  }
  const root = isRecord(contents) ? contents : NO_KEYS;

  const validKeys = [
    ...Object.keys(SETUP_BASE_KEYS),
    ...sections.map(({ section }) => section.key),
  ];
  for (const key of Object.keys(root)) {
    if (validKeys.includes(key)) continue;
    const plugin = FIRST_PARTY_SECTIONS[key];
    report(
      plugin
        ? `needs the ${plugin} plugin. Install it and register it in src/vitnode.config.ts and src/vitnode.api.config.ts`
        : `isn't a key here. Valid keys: ${listOf(validKeys)}. A plugin adds its own keys once it is registered in src/vitnode.api.config.ts`,
      [],
      key,
    );
  }

  const password = text().transform((value, context) => {
    const variable = /^\$\{(\w+)\}$/.exec(value)?.[1];
    const actual = variable === undefined ? value : env[variable];
    if (actual === undefined || actual === "") {
      context.addIssue({
        code: "custom",
        message: `reads the environment variable ${variable ?? ""}, which is not set`,
      });

      return z.NEVER;
    }
    if (acceptsNewPassword(actual)) return actual;
    context.addIssue({
      code: "custom",
      message: `is too short or too easy to guess. Use ${String(PASSWORD_MIN_LENGTH)} characters or more that aren't a common password, e.g. ${suggestPassword()}`,
    });

    return z.NEVER;
  });
  const email = text().pipe(z.email().max(USER_EMAIL_MAX_LENGTH).toLowerCase());

  const admin = check(
    strictObject({
      email,
      name: memberName.default(ADMIN_NAME),
      password,
    }),
    root.admin,
    ["admin"],
  );

  const shared =
    root.password === undefined
      ? undefined
      : check(password, root.password, ["password"]);

  const listed = check(
    z.array(
      z.preprocess(
        value => (isRecord(value) ? value : { name: value }),
        strictObject({
          email: email.optional(),
          name: memberName,
          password: password.optional(),
        }),
      ),
    ),
    root.members ?? [],
    ["members"],
  );

  const state: KitState = {
    file,
    ...(iconName ? { iconName } : {}),
    names: new Map(),
    notes: [],
    reactions: new Set(),
    storage,
  };
  const kit = createKit(state);

  const home =
    root.home === undefined || root.home === null
      ? undefined
      : check(homeSchema(kit, homeIcon(kit, iconName)), root.home, ["home"]);

  const names = check(
    strictObject(
      Object.fromEntries(
        sections.map(({ section }) => [
          section.key,
          text({ max: 40 }).optional(),
        ]),
      ),
    ),
    root.names ?? {},
    ["names"],
  );

  const sectionPlans = sections.flatMap(({ pluginId, section }) => {
    const value = root[section.key];
    if (value === undefined || value === null) return [];
    const parsed = check(section.schema(kit), value, [section.key]);

    return parsed === undefined ? [] : [{ pluginId, section, value: parsed }];
  });

  const moderatorNames = z.array(memberName);
  const moderators = check(
    z.record(
      text({ max: 255 }),
      z.preprocess(
        value =>
          Array.isArray(value)
            ? { members: value }
            : typeof value === "string"
              ? { members: [value] }
              : (value ?? {}),
        strictObject({
          can: z.preprocess(
            value => (typeof value === "string" ? [value] : value),
            z.array(text()).min(1).optional(),
          ),
          color: kit.color.optional(),
          members: z.preprocess(
            value => (typeof value === "string" ? [value] : value),
            moderatorNames.default([]),
          ),
        }),
      ),
    ),
    root.moderators ?? {},
    ["moderators"],
  );

  const moderatorPlans = Object.entries(moderators ?? {}).map(
    ([name, { can, color, members }]): SetupModeratorRole => {
      if (can === undefined) {
        return {
          ...(color === undefined ? {} : { color }),
          members,
          name,
          permissions: "all",
        };
      }
      const { grants, unknown } = resolveModeratorPermissions(can, permissions);
      for (const entry of unknown) {
        report(
          `"${entry}" isn't a moderator permission. Valid: ${listOf(
            [...new Set(permissions.map(moderatorPermissionName))].sort(),
          )}. Each applies to everything that has it. Narrow one to ${listOf([
            ...new Set(permissions.map(({ module }) => module)),
          ])} like ${permissions.at(-1)?.module ?? "topic"}.${permissions.at(-1)?.verb ?? "close"}. vitnode setup --help says what each allows`,
          ["moderators", name, "can", can.indexOf(entry)],
        );
      }

      return {
        ...(color === undefined ? {} : { color }),
        members,
        name,
        permissions: grants,
      };
    },
  );

  const members = collectMembers({
    admin,
    authors,
    listed: listed ?? [],
    moderators: moderatorPlans,
    report,
    shared,
    writers: state.names,
  });

  if (issues.length > 0 || admin === undefined) {
    throw new SetupFileError(
      issues
        .map(issue => ({ issue, offset: offsetOf(issue) ?? 0 }))
        .sort((a, b) => a.offset - b.offset)
        .map(({ issue, offset }) => {
          const path = pathText(
            issue.key === undefined ? issue.path : [...issue.path, issue.key],
          );

          return `${label}:${String(lines.linePos(offset).line || 1)} ${path === "" ? "" : `${path} `}${issue.message}`;
        }),
    );
  }

  return {
    admin,
    ...(home === undefined ? {} : { home }),
    members,
    moderators: moderatorPlans,
    names: Object.fromEntries(
      sections.flatMap(({ pluginId, section }) => {
        const name = names?.[section.key];

        return name === undefined ? [] : [[pluginId, name]];
      }),
    ),
    notes: state.notes,
    reactions: [...state.reactions],
    sections: sectionPlans,
  };
};

const collectMembers = ({
  admin,
  authors,
  listed,
  moderators,
  report,
  shared,
  writers,
}: {
  admin?: SetupAccount;
  authors: readonly string[];
  listed: readonly { email?: string; name: string; password?: string }[];
  moderators: readonly SetupModeratorRole[];
  report: (message: string, path: Path) => void;
  shared?: string;
  writers: ReadonlyMap<string, string>;
}): SetupMember[] => {
  const members = new Map<string, SetupMember & { path: Path }>();
  const adminKey = admin && nameKey(admin.name);

  const add = (
    entry: { email?: string; name: string; password?: string },
    path: Path,
  ) => {
    const address = entry.email ?? defaultEmail(entry.name);
    if (address === null) {
      report(
        `${entry.name} needs an email address of their own. Add { name: ${entry.name}, email: ... } to members`,
        path,
      );

      return;
    }
    const password = entry.password ?? shared;
    members.set(nameKey(entry.name), {
      email: address,
      emailGiven: entry.email !== undefined,
      name: entry.name,
      ...(password === undefined ? {} : { password }),
      path,
    });
  };

  listed.forEach((entry, index) => {
    const path = ["members", index];
    if (nameKey(entry.name) === adminKey) {
      report(`${entry.name} is the administrator already`, path);
    } else if (members.has(nameKey(entry.name))) {
      report(`${entry.name} is listed twice`, path);
    } else add(entry, path);
  });

  for (const [key, name] of writers) {
    if (key !== adminKey && !members.has(key)) add({ name }, []);
  }

  // Without a password for them, the site has no such members, as it may intend.
  for (const name of shared === undefined ? [] : authors) {
    if (nameKey(name) !== adminKey && !members.has(nameKey(name))) {
      add({ name }, []);
    }
  }

  const unprotected = [...members.values()].filter(
    member => member.password === undefined,
  );
  if (unprotected.length > 0) {
    report(
      `password is missing. ${listOf(unprotected.map(({ name }) => name))} sign in with it. Add one line: password: ${suggestPassword()}`,
      [],
    );
  }

  for (const role of moderators) {
    role.members.forEach((name, index) => {
      const key = nameKey(name);
      if (key === adminKey) {
        report(`${name} is the administrator, who can moderate already`, [
          "moderators",
          role.name,
          "members",
          index,
        ]);
      } else if (!members.has(key)) {
        add({ name }, ["moderators", role.name]);
      }
    });
  }

  const byEmail = Map.groupBy(
    [...(admin ? [{ ...admin, path: ["admin"] }] : []), ...members.values()],
    member => member.email,
  );
  for (const [address, owners] of byEmail) {
    const last = owners.at(-1);
    if (owners.length > 1 && last) {
      report(
        `${listOf(owners.map(({ name }) => name))} share the address ${address}. Give one of them another in members: { name, email }`,
        last.path,
      );
    }
  }

  return [...members.values()].map(({ path: _path, ...member }) => member);
};
