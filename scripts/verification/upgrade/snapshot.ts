import { createHash } from "node:crypto";

import type { DisposablePostgres } from "../runtime/postgres.ts";
import type { World } from "./fixture.ts";
import type { Role } from "./people.ts";

import { VerificationError } from "../errors.ts";
import { type Answer, BLOG, CORE, FORUM, Visitor } from "./client.ts";
import { PAGE } from "./customer.ts";
import { EXTENSION } from "./extension.ts";

export type Audience = "guest" | Role;
export type Visitors = Record<Audience, Visitor>;

/**
 * What a customer would notice, by path. Only values that have to stay the
 * same: no timestamps, no tokens and no fields a newer release may add.
 */
export type Snapshot = Record<string, string>;

const sha = (bytes: Buffer | string): string =>
  createHash("sha256").update(bytes).digest("hex");

type Json = Record<string, unknown>;

/** Reads `a.b.0.c` out of an answer, `undefined` where the path ends. */
const at = (value: unknown, path: string): unknown =>
  path
    .split(".")
    .reduce<unknown>(
      (current, key) => (current as Json | null | undefined)?.[key],
      value,
    );

const pick = (value: unknown, paths: readonly string[]): Json =>
  Object.fromEntries(paths.map(path => [path, at(value, path) ?? null]));

const listed = (
  value: unknown,
  path: string,
  paths: readonly string[],
): Json[] => {
  const items = at(value, path);
  // Never an empty list: a renamed key must not compare equal to itself.
  if (!Array.isArray(items)) throw new Error(`The answer has no "${path}".`);

  return items
    .map(item => pick(item, paths))
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
};

/** The words and the attachments of an editor document, in order. */
const words = (node: unknown): string => {
  const { attrs, content, text } = (node ?? {}) as {
    attrs?: Json;
    content?: unknown[];
    text?: string;
  };
  const file =
    attrs?.fileId === undefined
      ? ""
      : `[${String(attrs.name)} ${String(attrs.fileId)} ${String(attrs.size)}]`;

  return [text ?? "", file, ...(content ?? []).map(words)]
    .filter(part => part !== "")
    .join(" ");
};

const TITLE = /<title>([^<]*)<\/title>/;
/** Tags out, so markup may change and wording may not. */
const visible = (html: string): string =>
  html
    .replaceAll(/<(script|style|template)\b[\s\S]*?<\/\1>/g, " ")
    .replaceAll(/<[^>]*>/g, " ")
    .replaceAll(/\s+/g, " ");

/** Sentences whose presence or absence on a page is the point of that page. */
const PHRASES = [
  "Asking for the lighthouse.",
  "Crew only.",
  "Low water comes twice a day, an hour later each day.",
  "Night watch rota",
  "Nobody may read this yet.",
  "Odpływ jest dwa razy dziennie.",
  "On the breakwater.",
  "That explains the noise.",
  "tides.pdf",
  "Załóż konto",
  PAGE.heading,
  PAGE.link,
];

/**
 * Lets `limit` tasks run at a time, as one browser does. A few hundred
 * requests at once say more about the machine than about the site.
 */
const createGate = (limit: number) => {
  let free = limit;
  const waiting: (() => void)[] = [];

  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (free > 0) free -= 1;
    else await new Promise<void>(resolve => waiting.push(resolve));
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else free += 1;
    }
  };
};

const AUTHOR = ["author.id", "author.name"];

/**
 * Looks at the whole site as every kind of visitor, through the API and the
 * rendered pages, and at the rows no page shows.
 */
export const observe = async ({
  database,
  name,
  visitors,
  world,
}: {
  database: DisposablePostgres;
  /** The database the site runs on. */
  name: string;
  visitors: Visitors;
  world: World;
}): Promise<Snapshot> => {
  const facts: Snapshot = {};
  const gate = createGate(8);
  const note = (path: string, value: unknown) => {
    if (Object.hasOwn(facts, path)) throw new Error(`${path} noted twice.`);
    facts[path] = typeof value === "string" ? value : JSON.stringify(value);
  };
  const { article, attachment, cover, draft, forums, replies, topics, users } =
    world;

  const observeAs = async (audience: Audience) => {
    const visitor = visitors[audience];
    const look = async (
      key: string,
      path: string,
      read: (answer: Answer) => unknown,
    ) => {
      const answer = await gate(async () => visitor.request(path));
      note(
        `${audience}.${key}`,
        answer.status === 200
          ? { status: 200, ...(read(answer) as object) }
          : { status: answer.status },
      );
    };
    const file = ({ body, type }: Answer) => ({
      sha256: sha(body),
      size: body.length,
      type,
    });
    const page = async (key: string, path: string) =>
      look(`page.${key}`, path, ({ body }) => {
        const html = body.toString("utf8");
        const text = visible(html);

        return {
          named: html.includes("Harbour Club"),
          shows: PHRASES.filter(phrase => text.includes(phrase)),
          title: TITLE.exec(html)?.[1] ?? null,
        };
      });

    await Promise.all([
      look("session", `${CORE}/users/session`, ({ json }) =>
        pick(json, [
          "user.id",
          "user.email",
          "user.name",
          "user.nameCode",
          "user.roleId",
          "user.language",
          "user.isAdmin",
          "user.isModerator",
          "user.editorUploadKinds",
          "user.emailVerified",
        ]),
      ),
      look("site", `${CORE}/site/settings`, ({ json }) =>
        pick(json, ["siteName", "shortName"]),
      ),
      look("forums", `${FORUM}/content/forums`, ({ json }) => ({
        items: listed(json, "items", [
          "id",
          "name",
          "slug",
          "parentId",
          "position",
          "metadata.description",
          "access.canComment",
          "access.canDownloadAttachments",
          "access.canRead",
          "access.canView",
        ]),
      })),
      look("topics", `${FORUM}/content/topics`, ({ json }) => ({
        items: listed(json, "edges", [
          "id",
          "slug",
          "title",
          "forum",
          ...AUTHOR,
        ]),
      })),
      ...(["crew", "open"] as const).flatMap(which => [
        look(
          `topic.${which}`,
          `${FORUM}/content/topics/${topics[which].slug}`,
          ({ json }) => ({
            ...pick(json, ["id", "slug", "title", "forum", ...AUTHOR]),
            body: words(at(json, "body")),
          }),
        ),
        look(
          `permissions.${which}`,
          `${FORUM}/content/topics/permissions?ids=${String(topics[which].id)}`,
          ({ json }) => ({
            items: listed(json, "items", [
              "id",
              "canClose",
              "canComment",
              "canDelete",
              "canDownloadAttachments",
              "canEdit",
              "canHide",
              "canRead",
              "canView",
            ]),
          }),
        ),
        page(`topic.${which}`, `/forum/topics/${topics[which].slug}`),
      ]),
      look(
        "replies",
        `${FORUM}/content/comments?topic=${String(topics.open.id)}`,
        ({ json }) => ({
          items: (at(json, "edges") as unknown[])
            // The run writes one more after the upgrade, compared on its own.
            .filter(edge => replies.includes(Number(at(edge, "id"))))
            .sort((a, b) => Number(at(a, "id")) - Number(at(b, "id")))
            .map(edge => ({
              ...pick(edge, ["id", "slug", "parent.id", "topic.id", ...AUTHOR]),
              body: words(at(edge, "body")),
            })),
        }),
      ),
      look(
        "reactions",
        `${CORE}/reactions?pluginId=@vitnode/forum&type=forum.comment&ids=${String(replies[0])}`,
        ({ json }) => ({
          items: listed(json, "items", ["id", "counts", "viewer"]),
        }),
      ),
      look(
        "solution",
        `${FORUM}/forum/topics/${String(topics.open.id)}/solution`,
        ({ json }) =>
          pick(json, ["solution.commentId", "solution.moderator", "enabled"]),
      ),
      look(
        "attachment",
        `${FORUM}/content/topics/${String(topics.crew.id)}/files/${String(attachment.id)}`,
        file,
      ),
      look(
        "cover",
        `${BLOG}/content/blog/${String(article.id)}/files/${String(cover.id)}`,
        file,
      ),
      look("articles", `${BLOG}/content/blog`, ({ json }) => ({
        items: listed(json, "edges", ["id", "friendlyUrl", "title"]),
      })),
      look("draft", `${BLOG}/content/blog/${draft.slug}`, ({ json }) =>
        pick(json, ["id", "title"]),
      ),
      ...(["en", "pl"] as const).flatMap(locale => [
        look(
          `article.${locale}`,
          `${BLOG}/content/blog/${article.slugs[locale]}?locale=${locale}`,
          ({ json }) => ({
            ...pick(json, [
              "id",
              "title",
              "friendlyUrl",
              "categoryId",
              "coverImage.id",
              "coverImage.mimeType",
              "coverImage.size",
              "coverImageAlt",
              "authorId.0.id",
              "authorId.0.name",
              "locale",
            ]),
            content: words(at(json, "content")),
          }),
        ),
        page(
          `article.${locale}`,
          `${locale === "pl" ? "/pl" : ""}/blog/article/${article.slugs[locale]}`,
        ),
      ]),
      ...["gulls", "watch", "breakwater", "tide", "unfinished"].map(
        async word =>
          look(
            `search.${word}`,
            `${CORE}/search?search=${word}`,
            ({ json }) => ({
              items: listed(json, "edges", [
                "itemType",
                "itemId",
                "url",
                "title",
              ]).filter(
                ({ itemId, itemType }) =>
                  itemType !== "forum.comment" ||
                  replies.includes(Number(itemId)),
              ),
            }),
          ),
      ),
      ...(world.note === null
        ? []
        : [
            look("extension", `/api/${EXTENSION}/hello`, ({ json }) => ({
              notes: listed(json, "notes", ["id", "ownerId", "title"]),
            })),
            page("extension", `/${EXTENSION}`),
          ]),
      page("home", "/"),
      page("home.pl", "/pl"),
      page("own", PAGE.path),
      page("draft", `/blog/article/${draft.slug}`),
      page("forum", "/forum"),
    ]);
  };

  /** What only the control panel shows. */
  const observeAdmin = async () => {
    const { admin } = visitors;
    const read = async (path: string) => gate(async () => admin.send(path));
    const posts = `${BLOG}/admin/content/posts`;
    const [roles, staff, people, general, access, tree] = await Promise.all([
      read(`${CORE}/admin/roles/list?first=100&orderBy=id&order=asc`),
      Promise.all(
        (["admins", "moderators"] as const).map(async type =>
          read(`${CORE}/admin/staff/${type}?first=100`),
        ),
      ),
      Promise.all(
        Object.values(users).map(async id =>
          read(`${CORE}/admin/users/${String(id)}`),
        ),
      ),
      read(`${CORE}/admin/site/general`),
      Promise.all(
        Object.values(forums).map(async id =>
          read(`${FORUM}/admin/content/forum_forums/${String(id)}/access`),
        ),
      ),
      read(`${FORUM}/admin/content/forum_forums?first=50`),
    ]);
    note(
      "panel.roles",
      listed(roles, "edges", [
        "id",
        "name",
        "color",
        "default",
        "guest",
        "root",
        "protected",
        // Not `allowUploadFiles`: releases before canary.18 stored it and
        // ignored it. What members may upload is in each session above.
        "editorUploadKinds",
        "allowEditOwnContent",
        "allowDeleteOwnContent",
        "newMemberLinks",
        "requireMfa",
        "usersCount",
      ]),
    );
    note(
      "panel.staff",
      staff.map(answer =>
        listed(answer, "edges", [
          "id",
          "role.id",
          "user.id",
          "unrestricted",
          "protected",
        ]),
      ),
    );
    note(
      "panel.members",
      people.map(person => ({
        ...pick(person, ["id", "email", "name", "nameCode", "role.id"]),
        secondary: listed(person, "secondaryRoles", ["id"]),
      })),
    );
    note("panel.settings", pick(general, ["overrides", "revision"]));
    note(
      "panel.access",
      access.map(answer => pick(answer, ["report.overrides"])),
    );
    note(
      "panel.forums",
      listed(tree, "items", [
        "id",
        "name",
        "metadata.solutions",
        "translations",
      ]),
    );
    for (const [key, id] of [
      ["article", article.id],
      ["draft", draft.id],
    ] as const) {
      const [row, translations, revisions] = await Promise.all([
        read(`${posts}/${String(id)}`),
        read(`${posts}/${String(id)}/translations`),
        read(`${posts}/${String(id)}/revisions`),
      ]);
      note(`panel.${key}`, {
        ...pick(row, [
          "id",
          "status",
          "version",
          "authorId",
          "categoryId",
          "coverImage",
          "files.coverImage.name",
        ]),
        revisions: listed(revisions, "edges", [
          "id",
          "version",
          "operation",
          "actorUserId",
          "changedFields",
        ]),
        translations: (at(translations, "edges") as unknown[]).map(edge => ({
          ...pick(edge, [
            "locale",
            "status",
            "version",
            "values.title",
            "values.friendlyUrl",
          ]),
          content: words(at(edge, "values.content")),
        })),
      });
    }
  };

  const observeRows = async () => {
    const rows = async (sql: string) =>
      (await database.query(sql, name)).map(row => row.join(" "));
    note(
      "rows.memberships",
      await rows(
        `select u.id, u."roleId", s."roleId"
           from core_users u
           left join core_users_secondary_roles s on s."userId" = u.id
          order by 1, 3`,
      ),
    );
    note(
      "rows.passwords",
      await rows(
        `select id, md5(coalesce(password, '')) from core_users order by id`,
      ),
    );
    note(
      "rows.administrators",
      await rows(
        `select id, "roleId", "userId", unrestricted, protected
           from core_admin_permissions order by id`,
      ),
    );
    note(
      "rows.languages",
      await rows("select code from core_languages order by code"),
    );
    note(
      "rows.files",
      await rows("select id, key, size from core_files order by id"),
    );
  };

  await Promise.all([
    ...(["guest", "member", "crew", "moderator", "admin"] as const).map(
      observeAs,
    ),
    observeAdmin(),
    observeRows(),
  ]);

  return Object.fromEntries(
    Object.entries(facts).sort(([a], [b]) => (a < b ? -1 : 1)),
  );
};

export interface Difference {
  after: null | string;
  before: null | string;
  path: string;
}

/** Every fact that is not what it was, missing and new ones included. */
export const compare = (before: Snapshot, after: Snapshot): Difference[] =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .sort()
    .map(path => ({
      after: after[path] ?? null,
      before: before[path] ?? null,
      path,
    }))
    .filter(difference => difference.before !== difference.after);

const clip = (value: null | string): string =>
  (value ?? "nothing").slice(0, 700);

export const expectSame = (
  message: string,
  before: Snapshot,
  after: Snapshot,
): string => {
  const differences = compare(before, after);
  if (differences.length > 0) {
    throw new VerificationError(
      "upgrade-mismatch",
      message,
      differences.flatMap(difference => [
        difference.path,
        `  before ${clip(difference.before)}`,
        `  after  ${clip(difference.after)}`,
      ]),
    );
  }

  return `${String(Object.keys(before).length)} facts the same`;
};
