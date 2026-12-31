import { describe, expect, it } from "vitest";

import type { EnvVariablesVitNode } from "@/middlewares/global.middleware";

import { createMemoryDb } from "@/tests/memory-db";

import {
  createBookings,
  createCourses,
  createSupport,
} from "./member-workflows";

const alice = { id: 1, manage: false };
const bob = { id: 2, manage: false };
const staff = { id: 3, manage: true };
const database = () =>
  createMemoryDb().db as unknown as EnvVariablesVitNode["db"];

describe("member workflows", () => {
  it("allows one claimant, hides their identity and requires the owner to cancel", async () => {
    const { forUser } = createBookings("clinic");
    const db = database();
    const owner = forUser(db, alice);
    const other = forUser(db, bob);
    const desk = forUser(db, staff);
    const slot = new Date(Date.now() + 86400000).toISOString();
    const add = { op: "add", slot };
    expect(await owner.apply(add)).toBe(false);
    expect(await desk.apply({ op: "add", slot: "2001-01-01T10:00:00Z" })).toBe(
      false,
    );
    expect(await desk.apply(add)).toBe(true);
    expect(await desk.apply(add)).toBe(false);
    const book = { op: "book", id: 1 };
    const results = await Promise.all([owner.apply(book), other.apply(book)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    const winner = results[0] ? owner : other;
    const loser = results[0] ? other : owner;
    expect(await loser.list()).toEqual([
      { id: 1, slot, booked: true, mine: false },
    ]);
    expect(await winner.list()).toMatchObject([{ mine: true }]);
    const cancel = { op: "cancel", id: 1 };
    expect(await loser.apply(cancel)).toBe(false);
    expect(await desk.apply(cancel)).toBe(false);
    expect(await winner.apply(cancel)).toBe(true);
    expect(await loser.apply(book)).toBe(true);
  });

  it("hides course bodies and keeps completion separate across learners", async () => {
    const { forUser } = createCourses("school");
    const db = database();
    const learner = forUser(db, alice);
    const observer = forUser(db, bob);
    const teacher = forUser(db, staff);
    const course = { op: "add", title: "Fractions", body: "Lesson" };
    expect(await learner.apply(course)).toBe(false);
    expect(await teacher.apply(course)).toBe(true);
    expect(await teacher.list()).toMatchObject([{ body: "Lesson" }]);
    const enroll = { op: "enroll", id: 1 };
    const complete = { op: "complete", id: 1 };
    expect(await learner.apply(complete)).toBe(false);
    expect(await learner.apply({ ...enroll, id: 2 })).toBe(false);
    expect(await learner.apply(enroll)).toBe(true);
    expect(await learner.apply(complete)).toBe(true);
    expect(await learner.apply(enroll)).toBe(true);
    expect(await learner.list()).toMatchObject([
      { enrolled: true, completed: true, body: "Lesson" },
    ]);
    expect(await observer.list()).toEqual([
      { id: 1, title: "Fractions", enrolled: false, completed: false },
    ]);
    expect(await observer.apply(complete)).toBe(false);
    expect(await observer.apply(enroll)).toBe(true);
    expect(await observer.list()).toMatchObject([
      { enrolled: true, completed: false },
    ]);
  });

  it("limits ticket access to the requester and agents and seals closed threads", async () => {
    const { forUser } = createSupport("desk");
    const db = database();
    const requester = forUser(db, alice);
    const stranger = forUser(db, bob);
    const agent = forUser(db, staff);
    const add = { op: "add", title: "Invoice" };
    expect(await stranger.apply({ ...add, owner: alice.id })).toBe(false);
    expect(await requester.apply(add)).toBe(true);
    const reply = { op: "reply", id: 1, body: "Help" };
    expect(await stranger.apply(reply)).toBe(false);
    expect(await requester.apply({ ...reply, staff: true })).toBe(false);
    expect(await requester.apply(reply)).toBe(true);
    expect(await agent.apply({ ...reply, body: "Done" })).toBe(true);
    const close = { op: "close", id: 1 };
    expect(await requester.apply(close)).toBe(false);
    expect(await agent.apply(close)).toBe(true);
    expect(await agent.apply(reply)).toBe(false);
    expect(await requester.apply(reply)).toBe(false);
    expect(await stranger.list()).toEqual([]);
    expect(await requester.list()).toEqual([
      {
        id: 1,
        title: "Invoice",
        closed: true,
        replies: [
          { staff: false, body: "Help" },
          { staff: true, body: "Done" },
        ],
      },
    ]);
    expect(await agent.list()).toEqual(await requester.list());
  });

  it("filters before applying the ticket cursor and page limit", async () => {
    const { forUser } = createSupport("mail");
    const db = database();
    const member = forUser(db, alice);
    const other = forUser(db, bob);
    for (let i = 0; i < 21; i++)
      await other.apply({ op: "add", title: "Private" });
    await member.apply({ op: "add", title: "Mine" });
    expect(await member.list()).toMatchObject([{ id: 22, title: "Mine" }]);
    expect(await other.list()).toHaveLength(20);
    expect(await other.list(20)).toMatchObject([{ id: 21 }]);
  });
});
