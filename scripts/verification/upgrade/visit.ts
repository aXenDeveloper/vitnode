import { setTimeout as sleep } from "node:timers/promises";

import type { Session } from "../session.ts";
import type { World } from "./fixture.ts";
import type { Role } from "./people.ts";
import type { Hosting, Site } from "./site.ts";
import type { Visitors } from "./snapshot.ts";

import { VerificationError } from "../errors.ts";
import { CORE, Visitor } from "./client.ts";
import { createWorld } from "./fixture.ts";
import {
  type Authenticator,
  enableTwoFactor,
  openSession,
  PEOPLE,
  register,
  signIn,
} from "./people.ts";

export interface Settled {
  phone: Authenticator;
  visitors: Visitors;
  world: World;
}

/** Waits until the search index, filled after each post, has all of them. */
const waitForSearch = async (visitor: Visitor): Promise<void> => {
  const expected = { gulls: 3, tide: 1, watch: 1 };
  const deadline = Date.now() + 30_000;
  for (;;) {
    const found = Object.fromEntries(
      await Promise.all(
        Object.keys(expected).map(async word => {
          const { edges } = await visitor.send<{ edges: unknown[] }>(
            `${CORE}/search?search=${word}`,
          );

          return [word, edges.length] as const;
        }),
      ),
    );
    if (JSON.stringify(found) === JSON.stringify(expected)) return;
    if (Date.now() > deadline) {
      throw new VerificationError(
        "command-failed",
        "The search index never got everything that was posted.",
        [
          `expected ${JSON.stringify(expected)}`,
          `found ${JSON.stringify(found)}`,
        ],
      );
    }
    await sleep(100);
  }
};

/** Registers everybody and lets them fill the empty site. */
export const settle = async (
  session: Session,
  hosting: Hosting,
  { database, origin }: { database: string; origin: string },
): Promise<Settled> => {
  const mail = { owner: database, sink: hosting.mail };
  const users = {} as World["users"];
  // One after the other: the first account becomes the administrator, and the
  // ids have to be the same in every run.
  for (const role of ["admin", "crew", "member", "moderator"] as const) {
    users[role] = await register(origin, PEOPLE[role], mail);
  }
  const admin = await signIn(origin, PEOPLE.admin);
  const phone = await enableTwoFactor(admin, session.secrets);
  await openSession(admin, PEOPLE.admin, true, phone);
  const [crew, member, moderator] = await Promise.all(
    (["crew", "member", "moderator"] as const).map(async role =>
      signIn(origin, PEOPLE[role]),
    ),
  );
  const people: Record<Role, Visitor> = { admin, crew, member, moderator };
  const world = await createWorld(people, users);
  await waitForSearch(crew);

  return {
    phone,
    visitors: { ...people, guest: new Visitor(origin, "guest") },
    world,
  };
};

/** Everybody signs in again with the password and phone they had before. */
export const signEverybodyIn = async (
  { origin }: Site,
  phone: Authenticator,
): Promise<Visitors> => {
  const admin = await signIn(origin, PEOPLE.admin, { panel: true, phone });
  const [crew, member, moderator] = await Promise.all(
    (["crew", "member", "moderator"] as const).map(async role =>
      signIn(origin, PEOPLE[role]),
    ),
  );

  return {
    admin,
    crew,
    guest: new Visitor(origin, "guest"),
    member,
    moderator,
  };
};

/** The same browsers, cookies included, at another copy of the site. */
export const visitorsAt = (visitors: Visitors, origin: string): Visitors =>
  Object.fromEntries(
    Object.entries(visitors).map(([role, visitor]) => [
      role,
      visitor.at(origin),
    ]),
  ) as Visitors;

/** Who each browser is still signed in as. */
export const signedInAs = async (
  visitors: Visitors,
): Promise<Record<string, null | number>> =>
  Object.fromEntries(
    await Promise.all(
      Object.entries(visitors).map(async ([role, visitor]) => {
        const { user } = await visitor.send<{ user: null | { id: number } }>(
          `${CORE}/users/session`,
        );

        return [role, user?.id ?? null] as const;
      }),
    ),
  );
