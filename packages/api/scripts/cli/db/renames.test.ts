import { describe, expect, it } from "vitest";

import type { ExplainResult } from "./statements";

import { answerRenames, answerTo, parseRename } from "./renames";

const renames = [{ from: "enquiries", to: "applications" }];
const question = (kind: string, ...entity: string[]) => ({
  entity,
  kind,
  type: "rename_or_create",
});

describe("answering what drizzle-kit asks", () => {
  it("reads old=new", () => {
    expect(parseRename("enquiries = applications")).toEqual(renames[0]);
    expect(() => parseRename("applications")).toThrow("old=new");
  });

  it("renames the table, what is named after it, and nothing else", () => {
    expect(
      answerTo(question("table", "public", "app_pets_applications"), renames),
    ).toEqual({
      from: ["public", "app_pets_enquiries"],
      kind: "table",
      to: ["public", "app_pets_applications"],
      type: "rename",
    });
    expect(
      answerTo(
        question(
          "index",
          "public",
          "app_pets_applications",
          "app_pets_applications_user_idx",
        ),
        renames,
      ),
    ).toMatchObject({
      from: ["public", "app_pets_applications", "app_pets_enquiries_user_idx"],
      type: "rename",
    });
    expect(
      answerTo(
        question("column", "public", "app_pets_applications", "phone"),
        renames,
      ),
    ).toMatchObject({ type: "create" });
  });

  it("goes on until nothing is asked, and refuses a name that fits nothing", async () => {
    const rounds: ExplainResult[] = [
      {
        status: "missing_hints",
        unresolved: [question("index", "public", "applications", "a_idx")],
      },
      { statements: [], status: "ok" },
    ];
    const first: ExplainResult = {
      status: "missing_hints",
      unresolved: [question("table", "public", "applications")],
    };
    const ask = async () =>
      Promise.resolve(rounds.shift() ?? { status: "no_changes" as const });

    const { hints, planned } = await answerRenames(ask, first, renames);

    expect(hints.map(({ type }) => type)).toEqual(["rename", "create"]);
    expect(planned.status).toBe("ok");
    await expect(
      answerRenames(ask, first, [{ from: "cats", to: "dogs" }]),
    ).rejects.toThrow('No table or column went from "cats" to "dogs".');
  });
});
