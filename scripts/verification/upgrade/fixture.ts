import type { Role } from "./people.ts";

import { BLOG, CORE, FORUM, type Visitor } from "./client.ts";

/** A file the customer's members uploaded, to compare byte for byte. */
const PDF = Buffer.from("%PDF-1.4\n% synthetic tide table\n%%EOF\n");
/** One blue pixel. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

interface Node {
  attrs?: Record<string, unknown>;
  content?: Node[];
  text?: string;
  type: string;
}

/** An editor document of one paragraph, and maybe a block below it. */
const document = (text: string, ...blocks: Node[]): Node => ({
  content: [
    { content: [{ text, type: "text" }], type: "paragraph" },
    ...blocks,
  ],
  type: "doc",
});

const upload = (bytes: Buffer, name: string, type: string): FormData => {
  const form = new FormData();
  form.set("file", new File([new Uint8Array(bytes)], name, { type }));

  return form;
};

/** Where the customer's content is. Ids and links, never text. */
export interface World {
  article: { id: number; slugs: Record<"en" | "pl", string> };
  attachment: { id: number };
  cover: { id: number };
  crewRoleId: number;
  draft: { id: number; slug: string };
  forums: Record<"crew" | "open", number>;
  /** A record in the table of the customer's own plugin, when they have one. */
  note: null | number;
  replies: number[];
  topics: Record<"crew" | "open", { id: number; slug: string }>;
  users: Record<Role, number>;
}

interface Written {
  approval: null | { status: string };
  id: number;
  slug: string;
}

/** Nothing plain waits for a moderator, so a held post means a wrong setup. */
const published = (record: Written): Written => {
  if (record.approval !== null) throw new Error("The post was held back.");

  return record;
};

/** Files from a new member wait for a moderator, who lets this one through. */
const approve = async (admin: Visitor, { approval, id }: Written) => {
  if (approval?.status !== "pending") return;
  const { items } = await admin.send<{
    items: { id: number; itemId: string }[];
  }>(`${CORE}/moderation/approvals?contentTypeId=forum.topic&pageSize=100`);
  const held = items.find(({ itemId }) => itemId === String(id));
  if (!held) throw new Error("The held post is not in the approval queue.");
  const submission = `${CORE}/moderation/approvals/${String(held.id)}`;
  // From canary.18 on, an approval names the revision that was read. Earlier
  // releases neither give one nor ask for it.
  const { revision } = await admin.send<{ revision?: string }>(submission);
  await admin.post(`${submission}/approve`, { revision });
};

export const writeReply = async (
  author: Visitor,
  {
    parent = null,
    text,
    topic,
  }: { parent?: null | number; text: string; topic: number },
): Promise<number> =>
  published(
    await author.post<Written>(`${FORUM}/content/comments`, {
      values: { body: document(text), parent, topic },
    }),
  ).id;

/**
 * What a site collects over time, written through the running site by the
 * people it belongs to: roles and staff, an open and a restricted forum, a
 * discussion, an attachment, a bilingual article, a draft and settings.
 */
export const createWorld = async (
  people: Record<Role, Visitor>,
  users: World["users"],
): Promise<World> => {
  const { admin, crew, member } = people;

  const role = await admin.post<{ id: number }>(`${CORE}/admin/roles/create`, {
    allowUploadFiles: true,
    color: "hsl(200, 80%, 40%)",
    editorUploadKinds: ["image", "attachment"],
    name: [
      { languageCode: "en", value: "Harbour crew" },
      { languageCode: "pl", value: "Załoga portu" },
    ],
  });
  await admin.send(`${CORE}/admin/users/${String(users.crew)}`, {
    body: { secondaryRoleIds: [role.id] },
    method: "PATCH",
  });
  const staff = await admin.post<{ id: number }>(
    `${CORE}/admin/staff/entry/moderator`,
    { userId: users.moderator },
  );
  await admin.send(`${CORE}/admin/staff/entry/moderator/${String(staff.id)}`, {
    body: {
      permissions: [],
      unrestricted: true,
    },
    method: "PATCH",
  });

  const forum = async (body: object) =>
    admin.post<{ id: number }>(`${FORUM}/admin/content/forum_forums`, {
      parentId: null,
      ...body,
    });
  const open = await forum({
    metadata: { description: "Everything afloat", solutions: "enabled" },
    name: "Harbour talk",
    translations: { pl: { name: "Rozmowy portowe" } },
  });
  const restricted = await forum({ name: "Crew room" });
  await admin.put(
    `${FORUM}/admin/content/forum_forums/${String(restricted.id)}/access`,
    { overrides: { view: { mode: "roles", roleIds: [role.id] } } },
  );

  const topic = async (author: Visitor, values: object) =>
    author.post<Written>(`${FORUM}/content/topics`, { values });
  const question = published(
    await topic(member, {
      body: document("Asking for the lighthouse."),
      forum: open.id,
      title: "Where do gulls sleep?",
    }),
  );
  const answer = await writeReply(crew, {
    text: "On the breakwater.",
    topic: question.id,
  });
  const thanks = await writeReply(member, {
    parent: answer,
    text: "That explains the noise.",
    topic: question.id,
  });
  await member.put(`${CORE}/reactions`, {
    id: String(answer),
    pluginId: "@vitnode/forum",
    reaction: "like",
    type: "forum.comment",
  });
  await member.put(`${FORUM}/forum/topics/${String(question.id)}/solution`, {
    commentId: answer,
    expectedVersion: 0,
  });

  const form = upload(PDF, "tides.pdf", "application/pdf");
  form.set("contentType", "forum.topic");
  const attachment = await crew.send<{
    id: number;
    mimeType: string;
    name: string;
    size: number;
    url: string;
  }>(`${CORE}/users/files/editor`, { form, method: "POST" });
  const rota = await topic(crew, {
    body: document("Crew only.", {
      attrs: {
        fileId: attachment.id,
        mimeType: attachment.mimeType,
        name: attachment.name,
        size: attachment.size,
        src: attachment.url,
      },
      type: "attachment",
    }),
    forum: restricted.id,
    title: "Night watch rota",
  });
  await approve(admin, rota);

  const POSTS = `${BLOG}/admin/content/posts`;
  const category = await admin.post<{ id: number }>(
    `${BLOG}/admin/content/categories/localized`,
    {
      translations: [
        { locale: "en", values: { name: "Tides" } },
        { locale: "pl", values: { name: "Pływy" } },
      ],
      values: { color: "#0ea5e9" },
    },
  );
  const cover = await admin.send<{ id: number }>(
    `${POSTS}/uploads/coverImage`,
    {
      form: upload(PNG, "cover.png", "image/png"),
      method: "POST",
    },
  );
  const text = (title: string, content: string, alt: null | string = null) => ({
    content: document(content),
    coverImageAlt: alt,
    title,
  });
  const relations = { authorId: [users.admin], categoryId: [category.id] };
  const article = await admin.post<{ id: number }>(`${POSTS}/localized`, {
    translations: [
      {
        locale: "en",
        values: text(
          "Reading the tide tables",
          "Low water comes twice a day.",
          "A quiet harbour",
        ),
      },
      {
        locale: "pl",
        values: text(
          "Jak czytać tabele pływów",
          "Odpływ jest dwa razy dziennie.",
        ),
      },
    ],
    values: { ...relations, coverImage: cover.id },
  });
  await admin.post(`${POSTS}/${String(article.id)}/publish`);
  interface Translations {
    edges: {
      locale: "en" | "pl";
      values: { friendlyUrl: string };
      version: number;
    }[];
  }
  const translations = async (id: number) =>
    (await admin.send<Translations>(`${POSTS}/${String(id)}/translations`))
      .edges;
  const versions = await translations(article.id);
  await admin.put(`${POSTS}/${String(article.id)}/localized`, {
    translations: [
      {
        expectedVersion: versions.find(({ locale }) => locale === "en")
          ?.version,
        locale: "en",
        values: {
          content: document(
            "Low water comes twice a day, an hour later each day.",
          ),
        },
      },
    ],
  });
  const draft = await admin.post<{ id: number }>(`${POSTS}/localized`, {
    translations: [
      {
        locale: "en",
        values: text("Unfinished harbour notes", "Nobody may read this yet."),
      },
    ],
    values: relations,
  });
  await admin.put(`${CORE}/admin/site/general`, {
    overrides: { shortName: "Harbour", siteName: "Harbour Club" },
    revision: 0,
  });

  const slugOf = (edges: Translations["edges"], locale: "en" | "pl") => {
    const slug = edges.find(edge => edge.locale === locale)?.values.friendlyUrl;
    if (!slug) throw new Error(`The article has no ${locale} link.`);

    return slug;
  };

  return {
    article: {
      id: article.id,
      slugs: { en: slugOf(versions, "en"), pl: slugOf(versions, "pl") },
    },
    attachment: { id: attachment.id },
    cover: { id: cover.id },
    crewRoleId: role.id,
    draft: {
      id: draft.id,
      slug: slugOf(await translations(draft.id), "en"),
    },
    forums: { crew: restricted.id, open: open.id },
    note: null,
    replies: [answer, thanks],
    topics: {
      crew: { id: rota.id, slug: rota.slug },
      open: { id: question.id, slug: question.slug },
    },
    users,
  };
};
