/**
 * Fills the chats of a local install with fixture members and conversations,
 * to try the plugin with several accounts at once.
 *
 *   bun run demo:chats              # localhost:3000
 *   bun run demo:chats --cleanup    # deletes the fixture members and their chats
 *
 * What it makes:
 * - Ava, Ben, Chen, Dana (reads Polish) and Elif, plus Rowan, a moderator who
 *   may moderate the global chat. All sign in with the password it prints.
 * - Ava and Ben's direct conversation: formatting, code, files, a reply.
 * - A group of five with invites accepted, and a second one whose hundreds of
 *   messages in four languages Ava has not read.
 * - The global chat, Dana's request to Chen, Elif with direct messages turned
 *   off, and Chen blocked by Elif.
 *
 * Conversations go through the site's own APIs. Only the long history, the
 * dates, languages and the moderator grant are written straight to Postgres.
 * Running it again replaces the conversations of an earlier run. It refuses to run against anything but localhost.
 */
import { randomBytes } from "node:crypto";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";

import type { DemoSql } from "../types";
import type { FixturePerson, Line } from "./conversations";

import { answerOf, api, Client, CORE_PLUGIN } from "../lib/client";
import { loadDemoEnv, purgeDemoCache, withDemoDatabase } from "../lib/database";
import { richText } from "../lib/rich-text";
import {
  DIRECT,
  GLOBAL_LINES,
  GROUP,
  GROUP_LINES,
  LONG_GROUP,
  LONG_LINES,
  PEOPLE,
} from "./conversations";
import { recipePdf, stationPhoto } from "./files";

const CHATS = "@vitnode/chats";
const PASSWORD = "Demo123!";
const MODERATOR_GRANTS = [
  "can_remove",
  "can_silence",
  "can_pin",
  "can_view_reports",
  "can_manage_reports",
  "can_warn",
];
const LONG_COUNT = 420;
const LONG_UNREAD = 184;
const SCRIPT_DIR = dirname(resolve(process.argv[1] ?? "."));
const REPO_ROOT = resolve(SCRIPT_DIR, "../../..");

const { values: args } = parseArgs({
  options: {
    "admin-email": { default: "test@test.com", type: "string" },
    "admin-password": { default: "Test123!", type: "string" },
    base: { default: "http://localhost:3000", type: "string" },
    cleanup: { default: false, type: "boolean" },
  },
});

const base = new URL(args.base);
if (!["127.0.0.1", "localhost"].includes(base.hostname)) {
  throw new Error(`Refusing to fill ${base.origin}: it is not localhost.`);
}

const log = (line: string) => {
  console.log(`  ${line}`);
};
const chats = (path: string) => api(CHATS, path);
const emailOf = (handle: string) => `${handle}@demo.example.com`;
const clientId = () => randomBytes(12).toString("hex");

interface Member {
  client: Client;
  id: number;
  person: FixturePerson;
}
interface Sent {
  id: number;
  sequence: number;
}

const signIn = async (
  email: string,
  password: string,
  isAdmin = false,
): Promise<Client | null> => {
  const client = new Client(base, email);
  const result = await client.request(api(CORE_PLUGIN, "/users/sign_in"), {
    body: { email, password, ...(isAdmin ? { isAdmin: true } : {}) },
    method: "POST",
  });

  return result.ok ? client : null;
};

const signInAdmin = async (): Promise<Client> => {
  const admin = await signIn(args["admin-email"], args["admin-password"], true);
  if (!admin) {
    throw new Error(
      `Admin sign-in failed. Is the app running at ${base.origin}, and are --admin-email/--admin-password right?`,
    );
  }

  return admin;
};

const createMember = async (
  admin: Client,
  person: FixturePerson,
): Promise<Member> => {
  const email = emailOf(person.handle);
  const created = await admin.request<{ id?: number }>(
    api(CORE_PLUGIN, "/admin/users/create"),
    { body: { email, name: person.name, password: PASSWORD }, method: "POST" },
  );
  if (created.ok && created.data.id) {
    await admin.send(
      api(CORE_PLUGIN, `/admin/users/${String(created.data.id)}/verify-email`),
      { method: "POST" },
    );
  }
  const client = await signIn(email, PASSWORD);
  const session = await client?.request<{ user: { id: number } | null }>(
    api(CORE_PLUGIN, "/users/session"),
  );
  if (!client || !session?.data.user) {
    throw new Error(
      `Could not create or sign in "${person.name}" (${answerOf(created)}).`,
    );
  }

  return { client, id: session.data.user.id, person };
};

const withDatabase = async (work: (sql: DemoSql) => Promise<void>) => {
  const env = await loadDemoEnv(REPO_ROOT);
  if (!env.POSTGRES_URL) throw new Error("POSTGRES_URL is not set.");
  await withDemoDatabase(REPO_ROOT, env.POSTGRES_URL, work);
  if (env.REDIS_URL) {
    await purgeDemoCache(
      REPO_ROOT,
      { password: env.REDIS_PASSWORD, url: env.REDIS_URL },
      ["vitnode:"],
    );
  }
};

/** Language, time zone and headline, and Rowan's right to moderate the global chat. */
const setUpMembers = async (members: readonly Member[]) => {
  await withDatabase(async sql => {
    // A second run starts over instead of saying everything twice.
    await removeChats(
      sql,
      members.map(({ id }) => id),
    );
    for (const { id, person } of members) {
      await sql(
        `UPDATE core_users SET language = $2, "timeZone" = $3, headline = $4 WHERE id = $1`,
        [id, person.language, person.timeZone, person.headline],
      );
    }
    const moderator = members.find(member => member.person.handle === "rowan");
    await sql(`DELETE FROM core_moderators_permissions WHERE "userId" = $1`, [
      moderator?.id ?? 0,
    ]);
    await sql(
      `INSERT INTO core_moderators_permissions ("userId", permissions) VALUES ($1, $2::text::jsonb)`,
      [
        moderator?.id ?? 0,
        JSON.stringify(
          MODERATOR_GRANTS.map(permission => ({
            module: "global",
            permission,
            plugin: CHATS,
          })),
        ),
      ],
    );
  });
};

/** The global chat is off until an administrator turns it on. */
const turnOnGlobalChat = async (admin: Client) => {
  const settings = await admin.send<{
    globalEnabled: boolean;
    isPrivateStorageReady?: boolean;
  }>(chats("/admin/settings"));
  if (settings.globalEnabled) return;
  const { isPrivateStorageReady: _, ...values } = settings;
  await admin.send(chats("/admin/settings"), {
    body: { ...values, globalEnabled: true },
    method: "PUT",
  });
};

const run = async () => {
  const admin = await signInAdmin();
  if (args.cleanup) {
    await cleanUp(admin);

    return;
  }

  const members: Member[] = [];
  for (const person of PEOPLE) members.push(await createMember(admin, person));
  await setUpMembers(members);
  log(`members: ${String(members.length)}, password ${PASSWORD}`);
  const by = (handle: string): Member => {
    const found = members.find(member => member.person.handle === handle);
    if (!found) throw new Error(`No fixture member "${handle}".`);

    return found;
  };
  const mention = (handle: string) => {
    const found = members.find(member => member.person.handle === handle);

    return found && { id: found.id, label: found.person.name };
  };
  const bodyOf = (text: string) => richText(text, mention);
  const dates: { ago: number; id: number }[] = [];

  const files = {
    recipe: {
      bytes: recipePdf(),
      name: "meetup-recipe.pdf",
      type: "application/pdf",
    },
    station: {
      bytes: stationPhoto(),
      name: "brew-station.png",
      type: "image/png",
    },
  } as const;
  const upload = async (
    member: Member,
    conversationId: number,
    key: string,
  ) => {
    const file = files[key as keyof typeof files];
    const form = new FormData();
    form.append("file", new Blob([file.bytes], { type: file.type }), file.name);
    const { id } = await member.client.send<{ id: number }>(
      chats(`/files/${String(conversationId)}`),
      { form, method: "POST" },
    );

    return id;
  };

  const say = async (
    conversationId: number,
    lines: readonly Line[],
    first?: Sent,
  ) => {
    const sent: Sent[] = first ? [first] : [];
    if (first) dates.push({ ago: lines[0]?.ago ?? 0, id: first.id });
    for (const line of lines.slice(sent.length)) {
      const author = by(line.by);
      const fileIds: number[] = [];
      for (const key of line.files ?? []) {
        fileIds.push(await upload(author, conversationId, key));
      }
      const message = await author.client.send<Sent>(
        chats(`/messages/${String(conversationId)}`),
        {
          body: {
            body: bodyOf(line.text),
            clientId: clientId(),
            fileIds,
            replyToId: line.replyTo ? sent[line.replyTo - 1]?.id : undefined,
          },
          method: "POST",
        },
      );
      sent.push(message);
      dates.push({ ago: line.ago, id: message.id });
    }
    for (const [index, line] of lines.entries()) {
      for (const [emoji, handles] of Object.entries(line.react ?? {})) {
        for (const handle of handles) {
          await by(handle).client.send(
            chats(
              `/messages/${String(conversationId)}/${String(sent[index]?.id)}/reactions`,
            ),
            { body: { emoji }, method: "PUT" },
          );
        }
      }
    }

    return sent;
  };

  const startDirect = async (from: string, to: string, text: string) =>
    await by(from).client.send<{ conversation: { id: number }; message: Sent }>(
      chats("/conversations/direct"),
      {
        body: {
          message: { body: bodyOf(text), clientId: clientId() },
          userId: by(to).id,
        },
        method: "POST",
      },
    );

  const createGroup = async (group: {
    description: string;
    members: readonly string[];
    name: string;
    owner: string;
  }): Promise<number> => {
    const { id } = await by(group.owner).client.send<{ id: number }>(
      chats("/groups"),
      {
        body: {
          clientId: clientId(),
          description: group.description,
          memberIds: group.members.map(handle => by(handle).id),
          name: group.name,
          shareHistory: true,
        },
        method: "POST",
      },
    );
    const { invites } = await by(group.owner).client.send<{
      invites: { id: number; inviteeId: number }[];
    }>(chats(`/groups/${String(id)}/invites`));
    for (const invite of invites) {
      const invited = members.find(member => member.id === invite.inviteeId);
      await invited?.client.send(
        chats(`/groups/invites/${String(invite.id)}/accept`),
        { method: "POST" },
      );
    }

    return id;
  };

  const direct = await startDirect("ben", "ava", DIRECT[0]?.text ?? "");
  const directSent = await say(direct.conversation.id, DIRECT, direct.message);
  await by("ben").client.request(
    chats(
      `/messages/${String(direct.conversation.id)}/${String(directSent[1]?.id)}/pin`,
    ),
    { method: "PUT" },
  );
  log(`direct conversation: ${String(direct.conversation.id)}`);

  const group = await createGroup(GROUP);
  await say(group, GROUP_LINES);
  log(`group: ${String(group)}`);

  await turnOnGlobalChat(admin);
  const { conversation: global } = await by("ava").client.send<{
    conversation: { id: number } | null;
  }>(chats("/global"));
  if (global) await say(global.id, GLOBAL_LINES);
  log(global ? "global chat" : "global chat is off");

  await by("chen").client.send(chats("/account/preferences"), {
    body: { audience: "following" },
    method: "PATCH",
  });
  const request = await startDirect(
    "dana",
    "chen",
    "Cześć Chen! Widziałam Twój wpis o młynkach. Czy ten ręczny nadaje się też do espresso?",
  );
  dates.push({ ago: 95, id: request.message.id });
  await by("elif").client.send(chats("/account/preferences"), {
    body: { allowDirect: false },
    method: "PATCH",
  });
  await by("elif").client.send(
    api(CORE_PLUGIN, `/users/blocks/${String(by("chen").id)}`),
    { body: { level: "block" }, method: "PUT" },
  );
  log("message request, a member without direct messages, a blocked pair");

  const long = await createGroup(LONG_GROUP);
  await withDatabase(async sql => {
    await writeLongHistory(sql, long, handle => by(handle).id, bodyOf);
    for (const { ago, id } of dates) {
      await sql(
        `UPDATE chats_messages SET "createdAt" = now() - make_interval(mins => $2) WHERE id = $1`,
        [id, ago],
      );
    }
    // Whoever answered had read what came before.
    await sql(
      `UPDATE chats_members m
       SET "lastReadSequence" = greatest(m."lastReadSequence", s.last),
           "lastDeliveredSequence" = greatest(m."lastDeliveredSequence", s.last)
       FROM (SELECT "conversationId" id, "senderId" sender, max(sequence) last
             FROM chats_messages WHERE "senderId" IS NOT NULL GROUP BY 1, 2) s
       WHERE s.id = m."conversationId" AND s.sender = m."userId" AND s.id <> $1`,
      [long],
    );
    // Conversations sort by their newest message; the ones not dated here keep now.
    await sql(
      `UPDATE chats_conversations c SET "lastMessageAt" = m.at, "createdAt" = m.first
       FROM (SELECT "conversationId" id, max("createdAt") at, min("createdAt") first
             FROM chats_messages WHERE system IS NULL GROUP BY 1) m
       WHERE m.id = c.id AND c.id = ANY($1::text::int[])`,
      [
        `{${[
          direct.conversation.id,
          group,
          long,
          request.conversation.id,
          global?.id,
        ]
          .filter(id => id !== undefined)
          .join(",")}}`,
      ],
    );
  });
  log(
    `long group: ${String(long)}, ${String(LONG_COUNT)} messages, ${String(LONG_UNREAD)} unread for Ava`,
  );
};

/** Hundreds of messages over nine weeks; the last ones nobody but their authors has read. */
const writeLongHistory = async (
  sql: DemoSql,
  conversationId: number,
  idOf: (handle: string) => number,
  bodyOf: (text: string) => Record<string, unknown>,
) => {
  const [conversation] = await sql(
    `SELECT "lastSequence", mutation FROM chats_conversations WHERE id = $1 FOR UPDATE`,
    [conversationId],
  );
  const sequence = Number(conversation?.lastSequence);
  const mutation = Number(conversation?.mutation);
  for (let index = 1; index <= LONG_COUNT; index++) {
    const line = LONG_LINES[(index - 1) % LONG_LINES.length];
    if (!line) continue;
    const text = line.text.replace("{n}", String(index));
    const minutes =
      index > LONG_COUNT - LONG_UNREAD
        ? (LONG_COUNT - index) * 7 + 130
        : (LONG_COUNT - LONG_UNREAD - index) * 370 + 2900;
    await sql(
      `INSERT INTO chats_messages ("conversationId", sequence, mutation, "senderId", body, text, "createdAt")
       VALUES ($1, $2, $3, $4, $5::text::jsonb, $6, now() - make_interval(mins => $7))`,
      [
        conversationId,
        sequence + index,
        mutation + index,
        idOf(line.by),
        JSON.stringify(bodyOf(text)),
        text,
        minutes,
      ],
    );
  }
  await sql(
    `UPDATE chats_conversations SET "lastSequence" = $2, mutation = $3 WHERE id = $1`,
    [conversationId, sequence + LONG_COUNT, mutation + LONG_COUNT],
  );
  await sql(
    `UPDATE chats_messages SET "createdAt" = now() - interval '70 days' WHERE "conversationId" = $1 AND system IS NOT NULL`,
    [conversationId],
  );
  await sql(
    `UPDATE chats_members SET "lastReadSequence" = $2, "lastDeliveredSequence" = $2 WHERE "conversationId" = $1`,
    [conversationId, sequence + LONG_COUNT - LONG_UNREAD],
  );
};

/** Conversations only fixture members are in, and what they wrote elsewhere. */
const removeChats = async (sql: DemoSql, userIds: readonly number[]) => {
  const ids = `{${userIds.join(",")}}`;
  await sql(
    `DELETE FROM chats_conversations c WHERE c.kind <> 'global'
     AND EXISTS (SELECT 1 FROM chats_members m WHERE m."conversationId" = c.id)
     AND NOT EXISTS (SELECT 1 FROM chats_members m WHERE m."conversationId" = c.id
                     AND NOT (m."userId" = ANY($1::text::int[])))`,
    [ids],
  );
  await sql(
    `DELETE FROM chats_messages WHERE "senderId" = ANY($1::text::int[])`,
    [ids],
  );
  await sql(`DELETE FROM chats_starts WHERE "userId" = ANY($1::text::int[])`, [
    ids,
  ]);
  await sql(
    `DELETE FROM chats_preferences WHERE "userId" = ANY($1::text::int[])`,
    [ids],
  );
};

const cleanUp = async (admin: Client) => {
  const ids: number[] = [];
  await withDatabase(async sql => {
    for (const { handle } of PEOPLE) {
      const [row] = await sql(`SELECT id FROM core_users WHERE email = $1`, [
        emailOf(handle),
      ]);
      if (row) ids.push(Number(row.id));
    }
    await removeChats(sql, ids);
  });
  for (const id of ids) {
    const result = await admin.request(
      api(CORE_PLUGIN, `/admin/users/${String(id)}`),
      { body: { immediately: true }, method: "DELETE" },
    );
    if (!result.ok) log(`account ${String(id)}: ${answerOf(result)}`);
  }
  log(`accounts deleted: ${String(ids.length)}`);
};

void run().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
