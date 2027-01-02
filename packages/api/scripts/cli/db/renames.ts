import type { ExplainResult, MissingHint } from "./statements";

import { UserError } from "../errors";
import { isDataLossHint } from "./statements";

/** A table or column that got another name: `enquiries` became `applications`. */
export interface Rename {
  from: string;
  to: string;
}

/** An answer to one of drizzle-kit's questions, as its `--hints` takes them. */
export type RenameHint =
  | { entity: unknown; kind: string; type: "create" }
  | { from: string[]; kind: string; to: string[]; type: "rename" };

/** More questions than a schema change asks, one round after the other. */
const MAX_ROUNDS = 20;

/** Kinds named after their table, which follow it: `app_shop_orders_user_idx`. */
const isNamedAfterTable = (kind: string): boolean =>
  !["column", "schema", "table"].includes(kind);

/**
 * Reads `old=new`, as `--renamed` takes it.
 *
 * @throws {UserError} When it says something else.
 */
export const parseRename = (value: string): Rename => {
  const [from = "", to = "", ...rest] = value
    .split("=")
    .map(part => part.trim());
  if (!/^\w+$/.test(from) || !/^\w+$/.test(to) || rest.length > 0) {
    throw new UserError(`--renamed ${value}: write it as old=new.`, {
      hint: "For example --renamed enquiries=applications, for a table or a column.",
    });
  }

  return { from, to };
};

const renamedFrom = (
  name: string,
  kind: string,
  renames: readonly Rename[],
): string | undefined => {
  for (const { from, to } of renames) {
    if (name === to) return from;
    // A feature's table `orders` is `app_shop_orders` in the database.
    if (kind === "table" && name.endsWith(`_${to}`)) {
      return `${name.slice(0, -to.length)}${from}`;
    }
    if (isNamedAfterTable(kind) && `_${name}_`.includes(`_${to}_`)) {
      return `_${name}_`.replace(`_${to}_`, `_${from}_`).slice(1, -1);
    }
  }

  return undefined;
};

/** The answer to one question: renamed when `renames` says so, else new. */
export const answerTo = (
  { entity, kind = "table" }: MissingHint,
  renames: readonly Rename[],
): RenameHint => {
  const to = Array.isArray(entity) ? entity.map(String) : [String(entity)];
  const name = to.at(-1) ?? "";
  const from = renamedFrom(name, kind, renames);

  return from === undefined
    ? { entity: to, kind, type: "create" }
    : { from: [...to.slice(0, -1), from], kind, to, type: "rename" };
};

/**
 * Answers what drizzle-kit asks about changed names, until it asks no more: an
 * index is only asked about once its table is settled.
 *
 * @throws {UserError} When a rename is about nothing that changed.
 */
export const answerRenames = async (
  ask: (hints: readonly RenameHint[]) => Promise<ExplainResult>,
  first: ExplainResult,
  renames: readonly Rename[],
): Promise<{ hints: RenameHint[]; planned: ExplainResult }> => {
  const hints: RenameHint[] = [];
  let planned = first;
  for (
    let round = 0;
    round < MAX_ROUNDS && planned.status === "missing_hints";
    round += 1
  ) {
    const questions = planned.unresolved.filter(hint => !isDataLossHint(hint));
    if (questions.length === 0) break;
    hints.push(...questions.map(hint => answerTo(hint, renames)));
    planned = await ask(hints);
  }
  const unused = renames.find(
    ({ from }) =>
      !hints.some(
        hint =>
          hint.type === "rename" &&
          ["column", "table"].includes(hint.kind) &&
          `_${hint.from.at(-1) ?? ""}`.endsWith(`_${from}`),
      ),
  );
  if (unused) {
    throw new UserError(
      `No table or column went from "${unused.from}" to "${unused.to}".`,
      {
        hint: "Write the names as they are in the code. Nothing was written.",
      },
    );
  }

  return { hints, planned };
};
