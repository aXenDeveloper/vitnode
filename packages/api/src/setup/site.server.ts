import type { RichTextDocument } from "@/content/rich-text/document";

import { richTextToPlainText } from "@/content/rich-text/plain-text";

import type { SetupAccounts } from "./accounts.server";
import type { SiteComment } from "./comments";
import type { SetupClient, SetupSite, SetupTarget } from "./define";
import type { SetupLedger } from "./ledger.server";
import type { SetupReport } from "./report";

import { CORE_PLUGIN, SetupRequestError } from "./client.server";
import { commentText, takeComment } from "./comments";
import { SetupError, SetupMemberGoneError } from "./errors";
import { markdownToRichText } from "./markdown";
import { readAllPages } from "./pages";

interface CommentRow {
  author: null | number;
  body: RichTextDocument;
  id: number;
  parent: null | number;
}

interface Reactor {
  user: { id: number };
}

/** The module Content Engine serves comments under, on both sides. */
const COMMENTS_ADMIN = "/admin/content/comment";
const COMMENTS = "/content/comments";

const shorten = (text: string): string =>
  text.length > 40 ? `${text.slice(0, 40)}…` : text;

/** Whether the site has moved on: the parent is closed, restricted or gone. */
const isOutdated = (error: unknown): error is Error =>
  error instanceof SetupMemberGoneError ||
  (error instanceof SetupRequestError &&
    (error.status === 403 || error.status === 404));

/** What a section writes through, scoped to its plugin. */
export const createSetupSite = ({
  accounts,
  ledger,
  locale,
  pluginId,
  report,
}: {
  accounts: SetupAccounts;
  ledger: SetupLedger;
  locale: string;
  pluginId: string;
  report: SetupReport;
}): SetupSite => {
  const admin = accounts.admin.for(pluginId);
  const as = async (member?: string): Promise<SetupClient> =>
    (await accounts.as(member)).for(pluginId);
  const userId = (member?: string) => accounts.userId(member);
  const counted = new Set<string>();

  const once: SetupSite["once"] = async ({ find, key, noun, write }) => {
    const fullKey = [pluginId, ...key];
    const count = (state: "created" | "existing") => {
      const name = JSON.stringify(key);
      if (noun !== undefined && !counted.has(name)) report.record(noun, state);
      counted.add(name);
    };

    const known = ledger.idOf(fullKey);
    if (known !== undefined) {
      count("existing");

      return known;
    }

    try {
      const found = await find?.();
      const id = found ?? (await write());
      await ledger.remember(fullKey, id);
      count(found === undefined ? "created" : "existing");

      return id;
    } catch (error) {
      if (!ledger.isLaterRun || !isOutdated(error)) throw error;
      report.skip(error.message);

      return undefined;
    }
  };

  const reactors = async ({
    contentTypeId,
    id,
  }: SetupTarget): Promise<Set<number>> => {
    const found = new Set<number>();
    const client = await accounts.as();
    let cursor: null | string = null;
    do {
      const query = new URLSearchParams({
        id: String(id),
        pluginId,
        type: contentTypeId,
        ...(cursor === null ? {} : { cursor }),
      });
      const page: { edges: Reactor[]; nextCursor: null | string } =
        await client.send(`/reactions/users?${query.toString()}`);
      page.edges.forEach(({ user }) => found.add(user.id));
      cursor = page.nextCursor;
    } while (cursor !== null);

    return found;
  };

  const react: SetupSite["react"] = async (target, reactions) => {
    let already: Promise<Set<number>> | undefined;
    for (const { by, reaction } of reactions) {
      await once({
        find: async () => {
          const reactor = userId(by);
          already ??= reactors(target);

          return (await already).has(reactor) ? reactor : undefined;
        },
        key: ["reaction", target.contentTypeId, target.id, by],
        noun: "reaction",
        write: async () => {
          await (
            await accounts.as(by)
          ).send("/reactions", {
            body: {
              id: String(target.id),
              pluginId,
              reaction,
              type: target.contentTypeId,
            },
            method: "PUT",
            what: `reaction of ${by}`,
          });

          return userId(by);
        },
      });
    }
  };

  const publishHeld: SetupSite["publishHeld"] = async (
    contentTypeId,
    { approval, id, status },
  ) => {
    const held =
      approval?.status === "pending" ||
      (status !== undefined && status !== "published");
    if (!held) return;
    const staff = (await accounts.as()).for(CORE_PLUGIN);
    const query = new URLSearchParams({ contentTypeId, pageSize: "100" });
    const queue = await staff.send<{ items: { id: number; itemId: string }[] }>(
      `/moderation/approvals?${query.toString()}`,
    );
    const item = queue.items.find(entry => entry.itemId === String(id));
    if (!item) {
      throw new SetupError(
        `${contentTypeId} ${String(id)} waits for approval, but isn't in the queue. Approve it on the site.`,
      );
    }
    const path = `/moderation/approvals/${String(item.id)}`;
    const { revision } = await staff.send<{ revision: string }>(path);
    await staff.send(`${path}/approve`, { body: { revision } });
  };

  const discuss: SetupSite["discuss"] = async ({
    comments,
    contentTypeId,
    on,
  }) => {
    const record = Object.entries(on).flat();
    let onSite: Promise<SiteComment[]> | undefined;
    const readComments = async (): Promise<SiteComment[]> => {
      const rows = await readAllPages<CommentRow>(
        admin,
        COMMENTS_ADMIN,
        Object.fromEntries(
          Object.entries(on).map(([field, id]) => [field, String(id)]),
        ),
      );

      return rows
        .map(row => ({
          authorId: row.author,
          id: row.id,
          parentId: row.parent,
          text: commentText(richTextToPlainText(row.body)),
        }))
        .sort((a, b) => a.id - b.id);
    };

    const write = async (
      wanted: typeof comments,
      parent: null | number,
    ): Promise<void> => {
      const repeats = new Map<string, number>();
      for (const { body, by, reactions, replies } of wanted) {
        const document = markdownToRichText(body);
        const text = commentText(richTextToPlainText(document));
        const same = JSON.stringify([by, text]);
        const repeat = repeats.get(same) ?? 0;
        repeats.set(same, repeat + 1);

        const id = await once({
          find: async () => {
            onSite ??= readComments();

            return takeComment(await onSite, {
              authorId: userId(by),
              parentId: parent,
              text,
            });
          },
          key: [contentTypeId, ...record, parent, by ?? null, text, repeat],
          noun: "comment",
          write: async () => {
            const written = await (
              await as(by)
            ).send<{ id: number }>(COMMENTS, {
              body: { values: { ...on, body: document, parent } },
              what: `comment "${shorten(body)}"`,
            });
            await publishHeld(contentTypeId, written);

            return written.id;
          },
        });
        if (id === undefined) continue;
        await react({ contentTypeId, id }, reactions);
        await write(replies, id);
      }
    };
    await write(comments, null);
  };

  return {
    admin,
    adminRows: async <Row>(path: string, query: Record<string, string> = {}) =>
      readAllPages<Row>(admin, path, query),
    as,
    discuss,
    link: (label, path) => {
      report.link(label, path);
    },
    locale,
    once,
    publishHeld,
    react,
    richText: markdownToRichText,
    roleIds: async names => accounts.roleIds(names),
    userId,
  };
};
