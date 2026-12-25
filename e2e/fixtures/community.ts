import { type Account, type ApiClient, CORE, FORUM } from "./site.ts";

/** The document the editor stores for plain text, a paragraph per line. */
export const textDocument = (text: string) => ({
  content: text.split("\n").map(line => ({
    content: [{ text: line, type: "text" }],
    type: "paragraph",
  })),
  type: "doc",
});

/** What the forum answers for a new or edited topic or comment. */
export interface Written {
  id: number;
  /** `draft` while it waits for a moderator. */
  status?: string;
  version?: number;
}

export const createForum = async (
  admin: ApiClient,
  name: string,
): Promise<number> => {
  const { id } = await admin.send<{ id: number }>(
    "POST",
    `${FORUM}/admin/content/forum_forums`,
    { name },
  );

  return id;
};

export const createTopic = async (
  { api }: Account,
  { forum, text, title }: { forum: number; text: string; title: string },
): Promise<Written> =>
  api.send<Written>("POST", `${FORUM}/content/topics`, {
    values: { body: textDocument(text), forum, title },
  });

export const createComment = async (
  { api }: Account,
  { text, topic }: { text: string; topic: number },
): Promise<Written> =>
  api.send<Written>("POST", `${FORUM}/content/comments`, {
    values: { body: textDocument(text), parent: null, topic },
  });

interface Grant {
  module: string;
  permission: string;
  plugin: string;
  /** What the permission can be limited to, e.g. the forums. */
  scope?: string;
}

/**
 * Makes a member a moderator with exactly these permissions, each for every
 * resource of its scope.
 */
export const grantModerator = async (
  admin: ApiClient,
  { id: userId }: Account,
  grants: readonly Grant[],
): Promise<void> => {
  const { id } = await admin.send<{ id: number }>(
    "POST",
    `${CORE}/admin/staff/entry/moderator`,
    { userId },
  );
  await admin.send(
    "PATCH",
    `${CORE}/admin/staff/entry/moderator/${String(id)}`,
    {
      permissions: grants.map(({ scope, ...grant }) => ({
        ...grant,
        ...(scope ? { scope: { family: scope, mode: "all" } } : {}),
      })),
      unrestricted: false,
    },
  );
};
