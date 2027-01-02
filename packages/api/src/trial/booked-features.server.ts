import type { ResolvedFeatureTable } from "@/features/define";

import {
  calledOffValues,
  cartOf,
  columnLabel,
  isCreateField,
  referencesOf,
} from "@/features/define";
import { addDays, columnSchema, todayIn } from "@/features/schema";
import { closedColumns, durationOf, slotOf } from "@/features/slots";
import { updateFieldsOf } from "@/features/write";

import type { FeatureRows, TrialRow } from "./linked-features.server";

import { TrialSkipped } from "./findings";

const WRONG_VALUE = [400];
const CREATED = [201];
const DONE = [204];
const UNKNOWN = [404];
const CONFLICT = [409];

const lower = (table: ResolvedFeatureTable, key: string): string =>
  columnLabel(key, table.columns[key]).toLowerCase();

/** What the server works out is on the row, and nobody can send another value. */
export const tryComputed = async (
  rows: FeatureRows,
  table: ResolvedFeatureTable,
): Promise<string[]> => {
  const keys = Object.keys(table.compute);
  if (keys.length === 0) return [];
  const { parents, values } = await rows.prepare(table);
  const author = await rows.author(table, parents);
  const [first] = keys;
  const sent = { ...values, [first]: 0 };
  if (
    !rows.findings.expect(
      await rows.send(author, table, sent),
      WRONG_VALUE,
      `a member sending their own ${lower(table, first)}`,
    )
  ) {
    return [];
  }
  const row = await rows.add(table);
  const stored = await rows.find(row.owner, row);
  const shown = keys.map(
    key => `${lower(table, key)} ${JSON.stringify(stored?.[key] ?? null)}`,
  );

  return [`worked out by the server: ${shown.join(", ")}`];
};

/** What was paid stays, whatever becomes of the code and the rest of the row. */
const tryKeptPrice = async (
  rows: FeatureRows,
  row: TrialRow,
  codes: ResolvedFeatureTable,
  key: string,
): Promise<string[]> => {
  const computed = Object.keys(row.table.compute);
  const before = await rows.find(row.owner, row);
  const code = before?.[key] as Record<string, unknown> | null | undefined;
  const worth = updateFieldsOf(codes, true).find(field =>
    ["int", "number"].includes(codes.columns[field].kind),
  );
  const note = updateFieldsOf(row.table, false).find(
    field => row.table.columns[field].kind === "text",
  );
  if (!computed.length || !before || !code || !worth || !note) return [];
  const old = Number(code[worth]);
  const { min = 0 } = codes.columns[worth];
  const staff = await rows.staff();
  const answers = [
    await staff.send("PATCH", rows.path(codes, `/${String(code.id)}`), {
      [worth]: old > min ? old - 1 : old + 1,
    }),
    await row.owner.send("PATCH", rows.path(row.table, `/${String(row.id)}`), {
      [note]: typeof before[note] === "string" ? `${before[note]}.` : "Trial",
    }),
  ];
  const after = await rows.find(row.owner, row);
  if (
    !answers.every(({ status }) => DONE.includes(status)) ||
    !computed.every(field => before[field] === after?.[field])
  ) {
    return [];
  }

  return [
    `${computed.map(field => lower(row.table, field)).join(" and ")} kept when ${lower(codes, worth)} of ${lower(row.table, key)} changes later and ${lower(row.table, note)} is edited`,
  ];
};

/** A code works, a made-up one doesn't, and neither does one that has expired. */
export const tryCodes = async (
  rows: FeatureRows,
  table: ResolvedFeatureTable,
): Promise<string[]> => {
  const passed: string[] = [];
  for (const { column, key, table: target } of referencesOf(table)) {
    const codes = rows.feature.tables.get(target);
    if (column.by === undefined || !codes) continue;
    const label = lower(table, key);
    const good = await rows.add(table, { filled: [key] });
    const wrong = await rows.send(good.owner, table, {
      ...(await rows.prepare(table, { owner: good.owner })).values,
      [key]: "no-such-code",
    });
    if (
      rows.findings.expect(wrong, UNKNOWN, `a member with a wrong ${label}`)
    ) {
      passed.push(`wrong ${label} refused`);
    }
    passed.push(...(await tryKeptPrice(rows, good, codes, key)));
    const { until } = column;
    if (until === undefined) continue;
    const yesterday = addDays(todayIn(rows.timeZone), -1);
    const ended =
      codes.columns[until].kind === "date"
        ? yesterday
        : `${yesterday}T00:00:00.000Z`;
    // Its own form may refuse days that are over.
    const isPossible =
      isCreateField(codes, until, codes.columns[until]) &&
      columnSchema(
        until,
        codes.columns[until],
        todayIn(rows.timeZone),
      ).safeParse(ended).success;
    if (!isPossible) continue;
    const old = await rows.add(codes, { wanted: { [until]: ended } });
    const late = await rows.send(good.owner, table, {
      ...(await rows.prepare(table, { owner: good.owner })).values,
      [key]: old.values[column.by],
    });
    if (
      rows.findings.expect(late, CONFLICT, `a member with an expired ${label}`)
    ) {
      passed.push(`expired ${label} refused`);
    }
  }

  return passed;
};

const cancel = async (
  rows: FeatureRows,
  { id, owner, table }: TrialRow,
): Promise<boolean> => {
  const path = rows.path(table, `/${String(id)}`);
  const name = table.steps.find(step => step.cancel !== undefined)?.cancel;
  const [status] = calledOffValues(table);
  const answer =
    name !== undefined
      ? await owner.send("POST", `${path}/${name}`)
      : status === undefined
        ? await owner.send("DELETE", path)
        : await (
            await rows.staff()
          ).send("PATCH", path, {
            [status.key]: status.value,
          });

  return DONE.includes(answer.status);
};

/** Ordering takes from the stock, never more than there is, and gives it back. */
export const tryCart = async (
  rows: FeatureRows,
  table: ResolvedFeatureTable,
): Promise<string[]> => {
  const cart = cartOf(table);
  const products = rows.feature.tables.get(cart?.of ?? "");
  if (!cart || !products) return [];
  const { column, key } = cart;
  const { stock } = column;
  // An order that is taken, so that only what is in the cart decides.
  const { owner: author, values } = await rows.add(table);
  const passed: string[] = [];
  if (
    rows.findings.expect(
      await rows.send(author, table, { ...values, [key]: [] }),
      WRONG_VALUE,
      "a member with an empty cart",
    )
  ) {
    passed.push("empty cart refused");
  }
  if (stock === undefined) return passed;
  const product = await rows.add(products, {
    wanted: { ...column.where, [stock]: 2 },
  });
  const left = async () => {
    const stored = await rows.find(await rows.staff(), product);

    return Number(stored?.[stock]);
  };
  const order = async (quantity: number) =>
    rows.send(author, table, {
      ...values,
      [key]: [{ id: product.id, quantity }],
    });
  if (
    !rows.findings.expect(
      await order(3),
      CONFLICT,
      "a member ordering 3 of the last 2",
    )
  ) {
    return passed;
  }
  const answer = await order(2);
  if (answer.status === 409) {
    throw new TrialSkipped(
      `an order of the last 2 ${products.name} is refused`,
    );
  }
  if (!rows.findings.expect(answer, CREATED, "a member")) return passed;
  const after = await left();
  if (after !== 0) {
    rows.findings.problem(
      `POST /api/${rows.path(table)}: an order of 2 leaves ${String(after)} of 2 in ${products.name}.${stock}`,
    );

    return passed;
  }
  const isBack =
    (await cancel(rows, {
      id: Number(Reflect.get(answer.body as object, "id")),
      owner: author,
      parents: [],
      table,
      values: {},
    })) && (await left()) === 2;

  return [
    ...passed,
    `no more than in stock${isBack ? ", and back in stock once cancelled" : ""}`,
  ];
};

/** Somebody without the row that `needs` asks for is refused. */
export const tryNeeds = async (
  rows: FeatureRows,
  table: ResolvedFeatureTable,
): Promise<string[]> => {
  const needing = referencesOf(table).find(({ column }) => column.needs);
  if (!needing?.column.needs) return [];
  const wanted = Object.entries(needing.column.needs.where ?? {});
  const states =
    wanted.length === 0
      ? ""
      : ` where ${wanted.map(([key, value]) => `${key} is ${String(value)}`).join(" and ")}`;
  const row = await rows.add(table, { filled: [needing.key] });
  const other = await rows.outsider([row, ...row.parents]);

  return rows.findings.expect(
    await rows.send(other, table, row.values),
    CONFLICT,
    `a member without ${needing.column.needs.in}`,
  )
    ? [`only members with their own ${needing.column.needs.in}${states}`]
    : [];
};

/** The same time is refused to the next one, until the first is cancelled. */
export const tryOverlap = async (
  rows: FeatureRows,
  table: ResolvedFeatureTable,
): Promise<string[]> => {
  if (!table.noOverlap) return [];
  const row = await rows.add(table);
  const { create } = table;
  const other =
    create.by === "member" &&
    !referencesOf(table).some(({ column }) => column.own)
      ? await rows.outsider([row, ...row.parents])
      : row.owner;
  const again = await rows.send(other, table, row.values);
  if (!rows.findings.expect(again, CONFLICT, "somebody at the same time")) {
    return [];
  }
  const isFree =
    (await cancel(rows, row)) &&
    CREATED.includes((await rows.send(other, table, row.values)).status);

  return [
    `taken time refused${isFree ? ", and free again once cancelled" : ""}`,
  ];
};

/** Who books at the wrong time is refused, and what is cancelled is free again. */
export const trySlots = async (
  rows: FeatureRows,
  table: ResolvedFeatureTable,
): Promise<string[]> => {
  const slot = slotOf(table);
  if (!slot) return [];
  const { key, rule } = slot;
  const passed: string[] = [];
  const row = await rows.add(table);
  const other = await rows.outsider([row, ...row.parents]);
  const booker = table.create.by === "member" ? other : row.owner;
  const send = async (time: unknown) =>
    await rows.send(booker, table, { ...row.values, [key]: time });
  const taken = String(row.values[key]);
  if (
    !rows.findings.expect(
      await send(taken),
      CONFLICT,
      "somebody at a time that is taken",
    )
  ) {
    return passed;
  }
  const isFree =
    (await cancel(rows, row)) && CREATED.includes((await send(taken)).status);
  passed.push(
    `taken time refused${isFree ? ", and free again once cancelled" : ""}`,
  );
  const between = new Date(Date.parse(taken) + 60_000).toISOString();
  if (
    rows.findings.expect(
      await send(between),
      CONFLICT,
      "somebody at a time that is not offered",
    )
  ) {
    passed.push("times that are not offered refused");
  }

  const off = rows.feature.tables.get(rule.closed ?? "");
  const columns = off && closedColumns(off);
  const [time] = (await rows.freeTimes(table, row.values)).flat().slice(-5);
  if (off && columns && time !== undefined) {
    const start = Date.parse(time);
    await rows.add(off, {
      wanted:
        "day" in columns
          ? { [columns.day]: todayIn(rows.timeZone, new Date(start)) }
          : {
              [columns.from]: time,
              [columns.to]: new Date(start + 60_000).toISOString(),
            },
    });
    if (
      rows.findings.expect(
        await send(time),
        CONFLICT,
        `somebody at a time in ${off.name}`,
      )
    ) {
      passed.push(`times in ${off.name} refused`);
    }
  }

  const name = table.steps.find(step => step.cancel !== undefined)?.cancel;
  const { cancelBefore } = rule;
  const [soon] = (await rows.freeTimes(table, row.values)).flat();
  if (
    name === undefined ||
    cancelBefore === undefined ||
    soon === undefined ||
    Date.parse(soon) - Date.now() > durationOf(cancelBefore)
  ) {
    return passed;
  }
  const late = await send(soon);
  if (!CREATED.includes(late.status)) return passed;
  const path = rows.path(
    table,
    `/${String(Reflect.get(late.body as object, "id"))}/${name}`,
  );
  const isLate = rows.findings.expect(
    await booker.send("POST", path),
    CONFLICT,
    `a member later than ${cancelBefore} before`,
  );
  const staff = await rows.staff();
  if (
    isLate &&
    rows.findings.expect(await staff.send("POST", path), DONE, "staff")
  ) {
    passed.push(`too late to cancel less than ${cancelBefore} before`);
  }

  return passed;
};
