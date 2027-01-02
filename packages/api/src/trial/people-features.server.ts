import type { ResolvedFeatureTable, ResolvedPeople } from "@/features/define";

import { humanize } from "@/features/columns";
import {
  cartOf,
  columnLabel,
  isCreateField,
  referencesOf,
} from "@/features/define";
import { isStaffOnly } from "@/features/people";

import type { FeatureRows, TrialRow } from "./linked-features.server";

import { listed } from "./findings";

/** People of a rule in words. */
export const nameOf = (person: ResolvedPeople): string =>
  person.kind === "column"
    ? `the ${humanize(person.key).toLowerCase()}`
    : person.column === undefined
      ? person.table
      : `the ${humanize(person.column).toLowerCase()}`;

/** How many people are asked who only belongs to the other one. */
const MAX_PEOPLE = 8;
const CREATED = [201];
const REFUSED = [403, 404];

/** Another value of a flag or a choice, to see a row's other side. */
const oppositeOf = (
  table: ResolvedFeatureTable,
  key: string,
  value: unknown,
): unknown => {
  const { kind, options = [] } = table.columns[key];

  return kind === "flag"
    ? value !== true
    : kind === "choice"
      ? options.find(option => option !== value)
      : undefined;
};

/**
 * A row that `read` shows by the values of what it refers to, such as the posts
 * of a private group, under a parent that has the other ones.
 */
export const tryReadElsewhere = async (
  rows: FeatureRows,
  table: ResolvedFeatureTable,
): Promise<string[]> => {
  const passed: string[] = [];
  const conditions = [table.read, ...table.read.others].flatMap(({ where }) =>
    Object.entries(where),
  );
  for (const [key, where] of conditions) {
    if (typeof where !== "object" || where === null) continue;
    const parentTable = rows.feature.tables.get(table.columns[key].table ?? "");
    if (!parentTable) continue;
    const [name, value] = Object.entries(where)[0] ?? [];
    if (name === undefined) continue;
    const column = parentTable.columns[name];
    const opposite = oppositeOf(parentTable, name, value);
    if (opposite === undefined || !isCreateField(parentTable, name, column)) {
      continue;
    }
    for (const wanted of [value, opposite]) {
      const parent = await rows.add(parentTable, {
        wanted: { [name]: wanted },
      });
      const row = await rows.add(table, { parents: [parent] });
      const seen = await rows.tryRead(
        row,
        await rows.outsider([row, ...row.parents]),
      );
      passed.push(
        ...seen
          .filter(text => !text.startsWith("found"))
          .map(
            text =>
              `${text} where ${name} is ${typeof wanted === "boolean" ? (wanted ? "on" : "off") : `"${String(wanted)}"`}`,
          ),
      );
    }
  }

  return passed;
};

/** Somebody a rule names through a parent has no say under another parent. */
export const tryElsewhere = async (
  rows: FeatureRows,
  row: TrialRow,
): Promise<string[]> => {
  const { table } = row;
  const isThroughParent = (
    person: ResolvedPeople,
  ): person is Extract<ResolvedPeople, { kind: "table" }> =>
    person.kind === "table" && (person.at?.length ?? 0) > 0;
  const passed: string[] = [];
  const person = table.create.people?.find(isThroughParent);
  if (!person || table.create.by === "member") return [];
  const elsewhere = await rows.add(table);
  const own = await rows.insider(person, table, row);
  let member = await rows.insider(person, table, elsewhere);
  // Somebody the trial put in both has a say here too.
  for (
    let attempt = 1;
    attempt < MAX_PEOPLE && member && rows.isInside(person, row, member);
    attempt += 1
  ) {
    member = await rows.insider(person, table, elsewhere);
  }
  if (!member || !own || member === own) return [];
  if (rows.isInside(person, row, member)) return [];
  const place = person.at?.reduce(
    (name, key) =>
      rows.feature.tables.get(name)?.columns[key].table ?? person.table,
    table.name,
  );
  const who = `${nameOf(person)} of other ${place ?? person.table}`;
  const { values } = await rows.prepare(table, { parents: row.parents });
  if (
    rows.findings.expect(await rows.send(member, table, values), REFUSED, who)
  ) {
    passed.push("add");
  }
  if (table.update.people?.some(isThroughParent)) {
    const [key, value] =
      Object.entries(values).find(
        ([column]) =>
          table.columns[column].kind === "text" &&
          (table.update.fields?.includes(column) ?? true),
      ) ?? [];
    if (
      key !== undefined &&
      rows.findings.expect(
        await member.send("PATCH", rows.path(table, `/${String(row.id)}`), {
          [key]: value,
        }),
        REFUSED,
        who,
      )
    ) {
      passed.push("edit");
    }
  }
  if (table.remove.people?.some(isThroughParent)) {
    if (
      rows.findings.expect(
        await member.send("DELETE", rows.path(table, `/${String(row.id)}`)),
        REFUSED,
        who,
      )
    ) {
      passed.push("remove");
    }
  }

  return passed.length > 0 ? [`${who} can't ${listed(passed, "or")}`] : [];
};

const takesFrom = (
  { create }: ResolvedFeatureTable,
  belonging: string,
): Extract<ResolvedPeople, { kind: "table" }> | undefined =>
  create.people?.find(
    person => person.kind === "table" && person.table === belonging,
  ) as Extract<ResolvedPeople, { kind: "table" }> | undefined;

/** Who asked to join counts once somebody said yes, and not before. */
export const tryBelonging = async (
  rows: FeatureRows,
  table: ResolvedFeatureTable,
): Promise<string[]> => {
  const [key, { decision }] = Object.entries(table.columns).find(
    ([, column]) => column.decision,
  ) ?? ["", {}];
  if (!decision || decision.when === false) return [];
  const open = [...rows.feature.tables.values()].find(
    ({ create, name }) =>
      create.by === "staff" &&
      takesFrom({ create } as ResolvedFeatureTable, table.name)?.at?.length ===
        1 &&
      name !== table.name,
  );
  const person = open && takesFrom(open, table.name);
  const target = rows.feature.tables.get(
    table.columns[person?.of ?? ""]?.table ?? "",
  );
  if (!open || !person?.of || !target) return [];
  const about = await rows.add(target, {
    wanted: decision.when?.[person.of],
  });
  const asked = await rows.add(table, { parents: [about] });
  const member = rows.namedIn(asked).at(0) ?? asked.owner;
  const stored = await rows.find(asked.owner, asked);
  const first = table.columns[key].steps?.[0];
  if (stored?.[key] !== first) {
    rows.findings.problem(
      `POST /api/${rows.path(table)} starts ${table.name} as "${String(stored?.[key])}", expected "${String(first)}"`,
    );

    return [];
  }
  const sendOne = async (parents: readonly TrialRow[]) => {
    const { values } = await rows.prepare(open, { owner: member, parents });

    return rows.send(member, open, values);
  };
  const isHeld = rows.findings.expect(
    await sendOne([about]),
    REFUSED,
    `somebody who waits in ${table.name}`,
  );
  await rows.approve(asked);
  const isLetIn = rows.findings.expect(
    await sendOne([about]),
    CREATED,
    `somebody approved in ${table.name}`,
  );
  const elsewhere = await rows.add(target);
  const isOnlyThere = rows.findings.expect(
    await sendOne([elsewhere]),
    REFUSED,
    `somebody of another one of ${target.name}`,
  );

  return isHeld && isLetIn && isOnlyThere
    ? [`waiting ones can't add ${open.name} until approved, and only there`]
    : [];
};

const MAX_FILTERS = 3;

/** What people can narrow the list down by, on the page that has one. */
export const tryFilters = async (
  rows: FeatureRows,
  { owner, ...row }: TrialRow,
): Promise<string[]> => {
  const { table } = row;
  const page = rows.feature.pages.find(entry => entry.table === table.name);
  const isListed =
    page !== undefined ||
    referencesOf(table).every(({ column }) => column.optional);
  if (!isListed || cartOf(table)) return [];
  const passed: string[] = [];
  for (const [key, column] of Object.entries(table.columns)) {
    const target = rows.feature.tables.get(column.table ?? "");
    const isOffered =
      column.kind === "choice"
        ? !table.steps.length
        : column.kind === "ref" &&
          column.by === undefined &&
          target !== undefined &&
          target !== table &&
          !isStaffOnly(target.read);
    const value = row.values[key];
    if (!isOffered || value === undefined || value === null) continue;
    const other =
      column.kind === "choice"
        ? column.options?.find(option => option !== value)
        : 0;
    if (other === undefined || (page && key in page.where)) continue;
    const isShown = async (wanted: unknown) => {
      const query = new URLSearchParams({
        id: String(row.id),
        [key]: String(wanted),
      });
      const { body } = await owner.send(
        "GET",
        rows.path(table, `?${query.toString()}`),
      );

      return (body as { rows?: unknown[] }).rows?.length === 1;
    };
    if ((await isShown(value)) && !(await isShown(other))) {
      passed.push(columnLabel(key, column).toLowerCase());
    }
  }

  return passed.length > 0
    ? [
        `its list has ${passed.length > 1 ? "filters" : "a filter"} for ${listed(passed.slice(0, MAX_FILTERS), "and")}`,
      ]
    : [];
};
