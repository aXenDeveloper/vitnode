import type { ContentAccessAudience } from "@vitnode/api/content";
import type { SetupKit, SetupPost, SetupSite } from "@vitnode/api/setup";

import { defineSetup } from "@vitnode/api/setup";
import { z } from "zod";

import { commentRef, topicRef } from "./content/refs";

const TITLE_MIN_LENGTH = 3;
const TITLE_MAX_LENGTH = 200;

type Topic = SetupPost & {
  body: string;
  locked?: boolean;
  pinned?: boolean;
  title: string;
};

/** `everyone`, `members`, `staff`, or role names. */
type Audience = string[];

interface Forum {
  color?: string;
  description?: string;
  forums?: Forum[];
  icon?: string;
  name: string;
  post?: Audience;
  reply?: Audience;
  topics?: Topic[];
  view?: Audience;
}

const ACCESS_ACTIONS = {
  post: "create",
  reply: "comment",
  view: "view",
} as const;

const forumsSchema = (kit: SetupKit): z.ZodType<Forum[]> => {
  const audience = z.preprocess(
    value => (typeof value === "string" ? [value] : value),
    z.array(kit.text()).min(1).optional(),
  );
  const topic: z.ZodType<Topic> = kit.post({
    body: kit.text(),
    locked: z.boolean().optional(),
    pinned: z.boolean().optional(),
    title: kit.text({ max: TITLE_MAX_LENGTH, min: TITLE_MIN_LENGTH }),
  });
  const forum: z.ZodType<Forum> = kit.object({
    color: kit.color.optional(),
    description: kit.text().optional(),
    forums: z.lazy(() => kit.list(forum, "name")).optional(),
    icon: kit.icon.optional(),
    name: kit.text({ max: 255 }),
    post: audience,
    reply: audience,
    topics: kit.list(topic, "title").optional(),
    view: audience,
  });

  return kit.list(forum, "name");
};

interface SiteForum {
  id: number;
  name: string;
  parentId: null | number;
}

interface TopicRow {
  id: number;
  title: string;
}

const FORUMS = "/admin/content/forum_forums";

const same = (a: string, b: string): boolean =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

const audienceOf = async (
  site: SetupSite,
  names: Audience,
): Promise<ContentAccessAudience> => {
  const [only = ""] = names;
  if (names.length === 1 && (only === "everyone" || only === "members")) {
    return { mode: only };
  }

  return { mode: "roles", roleIds: await site.roleIds(names) };
};

/**
 * The rule to save for one action, or `null` to keep what the forum has. A rule
 * staff set on the site stays; only roles it lacks are added to a list of roles.
 */
export const mergeAudience = (
  current: ContentAccessAudience | undefined,
  wanted: ContentAccessAudience,
): ContentAccessAudience | null => {
  if (current === undefined) return wanted;
  if (current.mode !== "roles" || wanted.mode !== "roles") return null;
  const missing = wanted.roleIds.filter(id => !current.roleIds.includes(id));

  return missing.length === 0
    ? null
    : { ...current, roleIds: [...current.roleIds, ...missing] };
};

const writeAccess = async (
  site: SetupSite,
  forum: Forum,
  id: number,
): Promise<void> => {
  for (const [name, action] of Object.entries(ACCESS_ACTIONS)) {
    const names = forum[name as keyof typeof ACCESS_ACTIONS];
    if (!names) continue;
    const wanted = await audienceOf(site, names);

    await site.once({
      // The rule is part of it: changed in the file, it is applied once more.
      key: ["access", id, action, JSON.stringify(wanted)],
      write: async () => {
        const path = `${FORUMS}/${String(id)}/access`;
        const { report } = await site.admin.send<{
          report: { overrides: Record<string, ContentAccessAudience> };
        }>(path);
        const merged = mergeAudience(report.overrides[action], wanted);
        if (merged) {
          await site.admin.send(path, {
            body: { overrides: { ...report.overrides, [action]: merged } },
            method: "PUT",
            what: `access of ${forum.name}`,
          });
        }

        return id;
      },
    });
  }
};

const writeTopic = async (
  site: SetupSite,
  topic: Topic,
  forum: number,
): Promise<void> => {
  const what = `topic "${topic.title}"`;
  const id = await site.once({
    find: async () => {
      const rows = await site.adminRows<TopicRow>("/admin/content/topic", {
        forum: String(forum),
        search: topic.title,
      });

      return rows.find(({ title }) => same(title, topic.title))?.id;
    },
    key: ["topic", forum, topic.title],
    noun: "topic",
    write: async () => {
      const written = await (
        await site.as(topic.by)
      ).send<{ id: number }>("/content/topics", {
        body: {
          values: {
            body: site.richText(topic.body),
            forum,
            title: topic.title,
          },
        },
        what,
      });
      await site.publishHeld(topicRef.id, written);

      return written.id;
    },
  });
  if (id === undefined) return;

  await site.discuss({
    comments: topic.comments,
    contentTypeId: commentRef.id,
    on: { topic: id },
  });
  await site.react({ contentTypeId: topicRef.id, id }, topic.reactions);

  if (topic.pinned) {
    await site.once({
      key: ["pinned", id],
      write: async () => {
        await (
          await site.as()
        ).send(`/forum/topics/${String(id)}/pin`, {
          body: { pinned: true },
          method: "PUT",
          what: `pin on ${what}`,
        });

        return id;
      },
    });
  }
  if (topic.locked) {
    await site.once({
      key: ["locked", id],
      write: async () => {
        await (
          await site.as()
        ).send(`/content/topics/${String(id)}/close`, {
          method: "POST",
          what: `lock on ${what}`,
        });

        return id;
      },
    });
  }
};

const writeForums = async (
  site: SetupSite,
  forums: readonly Forum[],
  onSite: readonly SiteForum[],
  parentId: null | number,
): Promise<void> => {
  for (const forum of forums) {
    const { color, description, icon, name } = forum;
    const id = await site.once({
      find: async () =>
        Promise.resolve(
          onSite.find(
            entry => entry.parentId === parentId && same(entry.name, name),
          )?.id,
        ),
      key: ["forum", parentId, name],
      noun: "forum",
      write: async () => {
        const created = await site.admin.send<{ id: number }>(FORUMS, {
          body: {
            metadata: {
              ...(color === undefined ? {} : { color }),
              ...(description === undefined ? {} : { description }),
              ...(icon === undefined ? {} : { icon }),
            },
            name,
            parentId,
          },
          what: `forum "${name}"`,
        });

        return created.id;
      },
    });
    if (id === undefined) continue;

    await writeAccess(site, forum, id);
    // The newest topic is on top, so the file's first one goes last.
    for (const topic of (forum.topics ?? []).toReversed()) {
      await writeTopic(site, topic, id);
    }
    await writeForums(site, forum.forums ?? [], onSite, id);
  }
};

/** The `forum` section of the file `vitnode setup` reads. */
export default defineSetup({
  description:
    "list of { name, description, icon, color, topics, forums, view, post, reply }. view, post and reply take everyone, members, staff or role names. A topic is { title, body, by, pinned, locked, comments, reactions }",
  example: `
forum:
  - name: Announcements
    icon: megaphone
    post: staff
  - name: General
    description: Talk about anything
    icon: chats
    topics:
      - title: Introduce yourself
        by: Maya
        pinned: true
        body: |
          Say hello and tell us what you like.
        comments:
          - Leo: Hi everyone!
            replies:
              - Maya: Welcome, Leo.
        reactions: [Leo, Ada: love]
`,
  key: "forum",
  run: async (site, forums) => {
    const { items } = await site.admin.send<{ items: SiteForum[] }>(FORUMS);
    await writeForums(site, forums, items, null);
    site.link("Forum", "/forum");
  },
  schema: forumsSchema,
});
