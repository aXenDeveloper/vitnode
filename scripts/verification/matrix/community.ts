import { randomBytes } from "node:crypto";

import type { Profile } from "../profiles.ts";
import type { Session } from "../session.ts";

import { expectEqual } from "../checks.ts";
import { VerificationError } from "../errors.ts";
import { type Address, BLOG, CORE, FORUM, poll, Visitor } from "./client.ts";

interface Account {
  email: string;
  id: number;
  name: string;
  password: string;
}

/** What the people of a site did, to find again after a restart. */
export interface Community {
  admin: Account;
  /** Signed in to the site and to the AdminCP. */
  adminVisitor: Visitor;
  article?: { body: string; id: number; path: string; title: string };
  member: Account;
  memberVisitor: Visitor;
  topic?: { id: number; path: string; reply: string; title: string };
}

const TITLES = {
  article: "Harbour lights at dusk",
  articleBody: "The pier lamps come on at a quarter past eight.",
  reply: "On the breakwater, one eye open.",
  topic: "Where do gulls sleep?",
};

const paragraph = (text: string) => ({
  content: [{ content: [{ text, type: "text" }], type: "paragraph" }],
  type: "doc",
});

const newAccount = (session: Session, name: string): Omit<Account, "id"> => {
  const password = `Synthetic-${randomBytes(9).toString("hex")}-A1!`;
  session.secrets.push(password);

  return {
    email: `${name.toLowerCase().replaceAll(" ", "-")}@members.test`,
    name,
    password,
  };
};

const signIn = async (
  visitor: Visitor,
  { email, password }: Pick<Account, "email" | "password">,
  isAdmin = false,
): Promise<number> =>
  (
    await visitor.request("POST", `${CORE}/users/sign_in`, {
      email,
      password,
      ...(isAdmin ? { isAdmin } : {}),
    })
  ).status;

const sessionOf = async (
  visitor: Visitor,
): Promise<null | { isAdmin: boolean; name: string }> => {
  const { user } = await visitor.send<{
    user: null | { isAdmin: boolean; name: string };
  }>("GET", `${CORE}/users/session`);

  return user && { isAdmin: user.isAdmin, name: user.name };
};

const accepted = (status: number): boolean => status >= 200 && status < 300;

/**
 * The first account becomes the administrator, the second stays a member, and
 * the running API holds that difference. Without an email adapter nobody can
 * confirm an address, so both can sign in at once.
 */
const onboard = async (
  session: Session,
  address: Address,
  signal: AbortSignal,
): Promise<Community> => {
  const join = async (name: string) => {
    const person = newAccount(session, name);
    const visitor = new Visitor(name, address, signal);
    const { id } = await visitor.send<{ id: number }>(
      "POST",
      `${CORE}/users/sign_up`,
      person,
    );
    if (!accepted(await signIn(visitor, person))) {
      throw new VerificationError(
        "unexpected",
        `${name} cannot sign in after registering.`,
      );
    }

    return { account: { ...person, id }, visitor };
  };
  // One after the other: the first one has to be Ada.
  const { account: admin, visitor: adminVisitor } = await join("Ada Admin");
  const { account: member, visitor: memberVisitor } = await join("Mia Member");
  const guest = new Visitor("a guest", address, signal);
  const users = `${CORE}/admin/users/list`;
  expectEqual(
    "unexpected",
    "The first two accounts have the wrong access.",
    {
      admin: await sessionOf(adminVisitor),
      adminSignIn: accepted(await signIn(adminVisitor, admin, true)),
      adminUsers: (await adminVisitor.request("GET", users)).status,
      guest: await sessionOf(guest),
      member: await sessionOf(memberVisitor),
      memberSignIn: accepted(await signIn(memberVisitor, member, true)),
      memberUsers: [401, 403].includes(
        (await memberVisitor.request("GET", users)).status,
      ),
    },
    {
      admin: { isAdmin: true, name: admin.name },
      adminSignIn: true,
      adminUsers: 200,
      guest: null,
      member: { isAdmin: false, name: member.name },
      memberSignIn: false,
      memberUsers: true,
    },
  );
  session.check(
    "onboarding.accounts",
    "first account administers, second is a member and is refused the AdminCP API, a guest has no session",
  );

  return { admin, adminVisitor, member, memberVisitor };
};

const publishArticle = async (
  { admin, adminVisitor }: Community,
  guest: Visitor,
): Promise<NonNullable<Community["article"]>> => {
  const content = `${BLOG}/admin/content`;
  const category = await adminVisitor.send<{ id: number }>(
    "POST",
    `${content}/categories/localized`,
    {
      translations: [{ locale: "en", values: { name: "Harbour news" } }],
      values: { color: "#2563eb" },
    },
  );
  const article = await adminVisitor.send<{ id: number }>(
    "POST",
    `${content}/posts/localized`,
    {
      translations: [
        {
          locale: "en",
          values: {
            content: paragraph(TITLES.articleBody),
            coverImageAlt: null,
            title: TITLES.article,
          },
        },
      ],
      values: { authorId: [admin.id], categoryId: [category.id] },
    },
  );
  // A draft stays private until it is published.
  const { text: drafts } = await guest.request("GET", `${BLOG}/content/blog`);
  if (drafts.includes(TITLES.article)) {
    throw new VerificationError("unexpected", "A guest can read a draft.");
  }
  await adminVisitor.send(
    "POST",
    `${content}/posts/${String(article.id)}/publish`,
  );
  const list = await guest.pageWith("/blog", TITLES.article);
  const path = /href="(\/blog\/[^"]*harbour-lights-at-dusk[^"]*)"/.exec(
    list,
  )?.[1];
  if (path === undefined) {
    throw new VerificationError(
      "unexpected",
      "/blog lists the article without a link to it.",
    );
  }
  await guest.pageWith(path, TITLES.articleBody);

  return {
    body: TITLES.articleBody,
    id: article.id,
    path,
    title: TITLES.article,
  };
};

const discussTopic = async (
  { adminVisitor, memberVisitor }: Community,
  guest: Visitor,
): Promise<NonNullable<Community["topic"]>> => {
  const forum = await adminVisitor.send<{ id: number }>(
    "POST",
    `${FORUM}/admin/content/forum_forums`,
    { name: "Harbour talk" },
  );
  const topic = await memberVisitor.send<{ id: number }>(
    "POST",
    `${FORUM}/content/topics`,
    {
      values: {
        body: paragraph("Asking for a friend at the pier."),
        forum: forum.id,
        title: TITLES.topic,
      },
    },
  );
  await replyTo(adminVisitor, topic.id, TITLES.reply);
  const path = `/forum/topics/${String(topic.id)}-where-do-gulls-sleep`;
  await guest.pageWith(path, TITLES.reply);

  return { id: topic.id, path, reply: TITLES.reply, title: TITLES.topic };
};

export const replyTo = async (
  visitor: Visitor,
  topic: number,
  text: string,
): Promise<void> => {
  await visitor.send("POST", `${FORUM}/content/comments`, {
    values: { body: paragraph(text), parent: null, topic },
  });
};

/** Registers people and lets them use every plugin of the profile. */
export const openCommunity = async (
  session: Session,
  profile: Profile,
  address: Address,
  signal: AbortSignal,
): Promise<Community> => {
  const community = await onboard(session, address, signal);
  const guest = new Visitor("a guest", address, signal);
  if (profile.packages.includes("@vitnode/blog")) {
    community.article = await publishArticle(community, guest);
    session.check(
      "blog.article",
      `draft hidden, then published at ${community.article.path} and in a guest's server-rendered HTML`,
    );
  }
  if (profile.packages.includes("@vitnode/forum")) {
    community.topic = await discussTopic(community, guest);
    session.check(
      "forum.reply",
      `topic by the member, reply by the administrator, both in a guest's HTML of ${community.topic.path}`,
    );
  }

  return community;
};

/** Later on: old sessions, new sign-ins and everything written. */
export const revisitCommunity = async (
  session: Session,
  community: Community,
  address: Address,
  signal: AbortSignal,
  id = "restart.data",
): Promise<void> => {
  const { admin, article, member, memberVisitor, topic } = community;
  const guest = new Visitor("a guest", address, signal);
  const again = new Visitor(member.name, address, signal);
  const administrator = new Visitor(admin.name, address, signal);
  expectEqual(
    "unexpected",
    "An account does not work any more.",
    {
      admin: accepted(await signIn(administrator, admin, true)),
      member: accepted(await signIn(again, member)),
      session: (await sessionOf(memberVisitor.at(address)))?.name,
    },
    { admin: true, member: true, session: member.name },
  );
  if (article) await guest.pageWith(article.path, article.body);
  if (topic) await guest.pageWith(topic.path, topic.reply);
  session.check(
    id,
    [
      "the member's old session and new sign-ins work",
      ...(article ? ["the article is there"] : []),
      ...(topic ? ["the topic and its reply are there"] : []),
    ].join(", "),
  );
};

/** VitNode's WebSocket accepts the member's session. */
export const verifySocket = async (
  session: Session,
  profile: Profile,
  community: Community,
): Promise<void> => {
  const { memberVisitor } = community;
  if (profile.reportedNoSocket) {
    const { status } = await memberVisitor.request("GET", "/api/ws");
    if (status === 404) {
      session.skip(
        "defect.realtime",
        "GET /api/ws is 404: the generated Node.js API has no WebSocket, the guide says it does",
      );

      return;
    }
  }
  const socket = await memberVisitor.socket();
  socket.close();
  session.check("realtime.socket", "/api/ws upgrades the member's session");
};

/** A reply on one server reaches the topic's author, connected to another. */
export const verifyLiveReply = async (
  session: Session,
  community: Community,
  reader: Address,
  writer: Address,
  signal: AbortSignal,
): Promise<void> => {
  const { adminVisitor, memberVisitor, topic } = community;
  if (!topic) throw new Error("The profile has no forum.");
  const socket = await memberVisitor.at(reader).socket();
  try {
    const text = "Two of them, on the crane.";
    const before = socket.frames.length;
    await replyTo(adminVisitor.at(writer), topic.id, text);
    const frames = await poll(
      { signal, what: "A live message to the topic's author" },
      async () => Promise.resolve(socket.frames.slice(before)),
      received => received.some(frame => frame.includes("notification")),
    );
    session.check(
      "realtime.relay",
      `a reply through ${writer.api} reached the author's socket at ${reader.api} (${String(frames.length)} frames)`,
    );
  } finally {
    socket.close();
  }
};
