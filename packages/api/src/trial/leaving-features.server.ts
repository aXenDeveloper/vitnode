import type { ResolvedFeatureTable } from "@/features/define";

import { isForPeople } from "@/features/context";
import { isCreateField, referencesOf } from "@/features/define";
import { peopleSources } from "@/features/people";

import type { FeatureRows, TrialRow } from "./linked-features.server";

const DONE = [204];

/** What the tables of a feature refer to, one after the other, back to `to`. */
const tablesDownTo = (
  rows: FeatureRows,
  from: ResolvedFeatureTable,
  to: string,
): ResolvedFeatureTable[] | undefined => {
  if (from.name === to) return [from];
  for (const { table } of referencesOf(from)) {
    const parent = rows.feature.tables.get(table);
    if (!parent || table === from.name) continue;
    const rest = tablesDownTo(rows, parent, to);
    if (rest) return [...rest, from];
  }

  return undefined;
};

/** A row that only some people read, below a new one they belong to. */
const closedRow = async (
  rows: FeatureRows,
  [about, ...below]: readonly ResolvedFeatureTable[],
): Promise<undefined | { about: TrialRow; row: TrialRow }> => {
  const sides = Object.entries(about.columns).flatMap(([key, column]) =>
    column.kind === "flag" && isCreateField(about, key, column)
      ? [{ [key]: true }, { [key]: false }]
      : [],
  );
  for (const wanted of [{}, ...sides]) {
    const first = await rows.add(about, { wanted });
    let row = first;
    for (const table of below) {
      row = await rows.add(table, { parents: [row, ...row.parents] });
    }
    if (!(await rows.isOpenTo("member", row))) return { about: first, row };
  }

  return undefined;
};

/**
 * Somebody who wrote something below a row that only members of something read,
 * like an answer in a private group, and then leaves or is taken out: they
 * don't read that row any more, not even through what they wrote.
 */
export const tryLeaving = async (
  rows: FeatureRows,
  table: ResolvedFeatureTable,
): Promise<string[]> => {
  const reference = referencesOf(table).find(
    entry =>
      entry.table !== table.name && isForPeople(rows.feature, entry.table),
  );
  const parentTable = rows.feature.tables.get(reference?.table ?? "");
  if (!reference || !parentTable) return [];
  for (const source of peopleSources(rows.feature)) {
    const belonging = rows.feature.tables.get(source.table);
    const target = belonging?.columns[source.of ?? ""]?.table;
    if (!belonging || !source.of || !target || source.column) continue;
    const path = tablesDownTo(rows, parentTable, target);
    if (!path || path.length < 2) continue;
    const closed = await closedRow(rows, path);
    if (!closed) continue;
    const { about, row: parent } = closed;
    const person = [parentTable.read, ...parentTable.read.others]
      .flatMap(({ people }) => people)
      .find(entry => entry.kind === "table" && entry.table === belonging.name);
    const member = person && (await rows.insider(person, parentTable, parent));
    // They read what they wrote themselves.
    if (!member || member === parent.owner) continue;
    const row = await rows.add(table, {
      owner: member,
      parents: [parent, ...parent.parents],
    });
    const staff = await rows.staff();
    const { body } = await member.send("GET", rows.path(belonging, "?mine=1"));
    const places = (
      (body as { rows?: Record<string, unknown>[] }).rows ?? []
    ).filter(
      place =>
        (place[source.of ?? ""] as null | { id: number })?.id === about.id,
    );
    for (const { id } of places) {
      const answer = await staff.send(
        "DELETE",
        rows.path(belonging, `/${String(id)}`),
      );
      if (!rows.findings.expect(answer, DONE, "staff")) return [];
    }
    if (places.length === 0) continue;
    const own = await rows.find(member, row);
    const isStillThere =
      (await rows.find(member, parent)) !== undefined ||
      (own?.[reference.key] ?? null) !== null;
    if (isStillThere) {
      rows.findings.problem(
        `GET /api/${rows.path(table)} shows somebody who left ${belonging.name} a row of ${parentTable.name}`,
      );

      return [];
    }

    return [
      `who leaves ${belonging.name} can't read ${parentTable.name} any more`,
    ];
  }

  return [];
};
