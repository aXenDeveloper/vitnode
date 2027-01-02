import { describe, expect, it } from "vitest";

import { choice, date, defineFeature, flag, ref, text } from "@/feature";
import { resolveFeature } from "@/features/define";

import type { MemberOptions, TrialPeople } from "./people.server";

import { Visitor } from "./api.server";
import { tryFeatures } from "./features.server";
import { TrialFindings } from "./findings";

const squads = resolveFeature(
  "squads",
  defineFeature({
    tables: {
      squads: {
        authorJoins: "members",
        columns: {
          note: text({ max: 40 }),
          status: choice(["open", "closed"], { default: "open" }),
        },
        create: "member",
        read: "everyone",
        remove: "owner",
        update: { by: "staff", fields: ["status"] },
      },
      members: {
        columns: { squad: ref("squads", { max: 3, oncePerUser: true }) },
        create: "member",
        read: "everyone",
        remove: "owner",
      },
    },
    title: "Squads",
  }),
);

const orders = resolveFeature(
  "orders",
  defineFeature({
    tables: {
      orders: {
        columns: { day: date({ from: "tomorrow" }) },
        create: { by: "member", if: () => true },
        read: "everyone",
      },
    },
    title: "Orders",
  }),
);

const bookings = resolveFeature(
  "bookings",
  defineFeature({
    tables: {
      rooms: {
        actions: { retire: { by: "staff", set: { free: false } } },
        columns: { free: flag({ ask: true, default: true }) },
        read: "everyone",
      },
      bookings: {
        columns: { room: ref("rooms") },
        create: {
          by: "member",
          if: ({ row }) => row.room.free || "This room is taken.",
        },
        read: "everyone",
      },
    },
    title: "Bookings",
  }),
);

interface Row {
  free?: boolean;
  id: number;
  owner: string;
  squad?: number;
  table: string;
}

/** What may be wrong with the site the trial finds. */
interface Mistakes {
  anyoneRemoves?: boolean;
  condition?: string;
  /** Refuses this many rows first, like days on which a shop is closed. */
  closedDays?: number;
  /** The day a shop is closed, 0 for Sunday. */
  closedOn?: number;
  noMaximum?: boolean;
}

/** The feature's API as it is declared, apart from its mistakes. */
const fakeSite = (mistakes: Mistakes = {}) => {
  const rows = new Map<number, Row>();
  const staff = new Set<string>();
  let lastId = 0;
  let closedDays = mistakes.closedDays ?? 0;
  const add = (row: Omit<Row, "id">) => {
    lastId += 1;
    rows.set(lastId, { ...row, id: lastId });

    return lastId;
  };
  const inSquad = (id: number) =>
    [...rows.values()].filter(({ squad }) => squad === id);

  const answer = async (
    who: null | string,
    request: Request,
  ): Promise<[status: number, body?: object]> => {
    const { pathname, searchParams } = new URL(request.url);
    const [, , , , table, id] = pathname.split("/");
    if (request.method === "GET") {
      const row = rows.get(Number(searchParams.get("id")));

      return [
        200,
        {
          rows: row
            ? [
                {
                  id: row.id,
                  members: {
                    count: inSquad(row.id).length,
                    max: 3,
                    taken: inSquad(row.id).length,
                  },
                  status: "open",
                },
              ]
            : [],
        },
      ];
    }
    if (who === null) return [401];
    if (request.method === "POST") {
      if (mistakes.condition && table === "members") {
        return [409, { message: mistakes.condition }];
      }
      if (closedDays > 0) {
        closedDays -= 1;

        return [409, { message: "Closed on that day." }];
      }
      if (table === "squads") {
        const created = add({ owner: who, table });
        add({ owner: who, squad: created, table: "members" });

        return [201, { id: created }];
      }
      if (table === "rooms") {
        if (!staff.has(who)) return [403];
        const room = rows.get(Number(id));
        if (room) {
          room.free = false;

          return [204];
        }
        const { free = true } = (await request.json()) as { free?: boolean };

        return [201, { id: add({ free, owner: who, table }) }];
      }
      if (table === "bookings") {
        const { room } = (await request.json()) as { room: number };

        return rows.get(room)?.free
          ? [201, { id: add({ owner: who, table }) }]
          : [409, { message: "This room is taken." }];
      }
      if (table === "orders") {
        const { day } = (await request.clone().json()) as { day: string };

        return new Date(day).getUTCDay() === mistakes.closedOn
          ? [409, { message: "Closed on Mondays." }]
          : [201, { id: add({ owner: who, table }) }];
      }
      const { squad } = (await request.json()) as { squad: number };
      const members = inSquad(squad);
      if (
        members.some(({ owner }) => owner === who) ||
        (members.length >= 3 && !mistakes.noMaximum)
      ) {
        return [409];
      }

      return [201, { id: add({ owner: who, squad, table }) }];
    }
    const row = rows.get(Number(id));
    if (!row) return [404];
    if (request.method === "PATCH") return [staff.has(who) ? 204 : 403];
    if (row.owner !== who && !staff.has(who) && !mistakes.anyoneRemoves) {
      return [403];
    }
    rows.delete(row.id);

    return [204];
  };

  let count = 0;
  const visitor = (isGuest: boolean) => {
    count += 1;
    const name = `member-${String(count)}`;

    return new Visitor(
      {
        fetch: async request => {
          const [status, body] = await answer(isGuest ? null : name, request);

          return new Response(body ? JSON.stringify(body) : null, { status });
        },
      },
      { address: "", name },
    );
  };
  const guest = visitor(true);
  const members: Visitor[] = [];
  const people = {
    guest: () => guest,
    settle: async () => Promise.resolve(),
    hasWritesLeft: () => true,
    notified: async () => Promise.resolve(new Set<string>()),
    join: async ({ grants }: MemberOptions = {}) => {
      const member = visitor(false);
      if (grants) staff.add(member.name);

      return Promise.resolve(member);
    },
    take: async (wanted: number) => {
      while (members.length < wanted) members.push(visitor(false));

      return Promise.resolve(members.slice(0, wanted));
    },
  } as unknown as TrialPeople;

  return people;
};

const trySite = async (mistakes?: Mistakes) => {
  const findings = new TrialFindings();
  const lines = await tryFeatures({
    features: [squads],
    findings,
    people: fakeSite(mistakes),
    roles: [
      { id: 2, name: "Moderator", permissions: [], unrestricted: true },
      { id: 3, name: "Helper", permissions: [], unrestricted: false },
    ],
    timeZone: "UTC",
  });

  return { problems: findings.problems, text: lines[0]?.text };
};

describe("tryFeatures", () => {
  it("derives what to try from the tables", async () => {
    expect(await trySite()).toEqual({
      problems: [],
      text: "squads: add, its author is in members and can't leave it, staff: change status, author: remove. members: add, once per member, 4th refused (max 3), author: remove. Guests and everybody else refused. Staff are administrators and Moderator",
    });
  });

  it("reports a rule that is not kept", async () => {
    const { problems, text: result } = await trySite({ anyoneRemoves: true });

    expect(problems).toEqual([
      expect.stringMatching(
        /^DELETE \/api\/features\/squads\/squads\/\d+ as another member: expected 403 or 404, got 204$/,
      ),
      expect.stringMatching(
        /^DELETE \/api\/features\/squads\/members\/\d+ as another member: expected 403 or 404, got 204$/,
      ),
    ]);
    expect(result).not.toContain("everybody else refused");
  });

  it("reports a maximum that is not kept", async () => {
    expect((await trySite({ noMaximum: true })).problems).toEqual([
      "POST /api/features/squads/members as number 4 of at most 3: expected 409, got 201",
    ]);
  });

  it("does not take the refusal of a custom condition for a mistake", async () => {
    const withCondition = resolveFeature(
      "squads",
      defineFeature({
        tables: {
          members: {
            columns: { nickname: text({ max: 20 }) },
            create: { by: "member", if: () => "Not today." },
            read: "everyone",
          },
        },
        title: "Squads",
      }),
    );
    const findings = new TrialFindings();

    expect(
      await tryFeatures({
        features: [withCondition],
        findings,
        people: fakeSite({ condition: "Not today." }),
        roles: [],
        timeZone: "UTC",
      }),
    ).toEqual([
      {
        label: "/squads",
        text: 'not tried: adding to members answers "Not today" for made-up values',
      },
    ]);
    expect(findings.problems).toEqual([]);
  });

  it("tries another day when a condition refuses one", async () => {
    const [{ text: line }] = await tryFeatures({
      features: [orders],
      findings: new TrialFindings(),
      people: fakeSite({ closedDays: 2 }),
      roles: [],
      timeZone: "UTC",
    });

    expect(line).not.toContain("not tried: adding");
    expect(line).not.toContain("answers");
  });

  it("says which days a condition refuses", async () => {
    const [{ text: line }] = await tryFeatures({
      features: [orders],
      findings: new TrialFindings(),
      people: fakeSite({ closedOn: 1 }),
      roles: [],
      timeZone: "UTC",
    });

    expect(line).toMatch(/day Mon \d{4}-\d\d-\d\d answers "Closed on Mondays"/);
  });

  it("says what a condition answers for a parent in another state", async () => {
    const findings = new TrialFindings();
    const [{ text: line }] = await tryFeatures({
      features: [bookings],
      findings,
      people: fakeSite(),
      roles: [],
      timeZone: "UTC",
    });

    expect(line).toContain(
      'rooms with free off answers "This room is taken", rooms after retire answers "This room is taken"',
    );
  });
});
