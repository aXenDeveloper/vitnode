import type { SQL } from "drizzle-orm";

import { and, eq, getTableName, inArray, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { core_users } from "@/database/users";
import {
  isPgReferenceViolation,
  PG_ERROR_CODES,
  pgConstraintName,
  pgErrorCode,
} from "@/lib/api/pg-error";

import type { RefWhere } from "./columns";
import type { FeatureScope } from "./context";
import type {
  AnyFeatureRow,
  FeatureEffect,
  FeatureEffects,
  ResolvedFeatureTable,
  ResolvedRule,
} from "./define";
import type { FeaturePgTable } from "./tables";

import {
  claimCart,
  claimPlaces,
  claimTime,
  computedValues,
  moveClaims,
  needsMessage,
  ownedAmong,
  resolveTyped,
  unavailableMessage,
} from "./claims";
import {
  ALREADY_DONE,
  checkRefusalOf,
  createRefusalOf,
  FeatureError,
  guardArgs,
  hasEnded,
  isAvailable,
  mayBeAmong,
  moveRefusalOf,
  refusalOf,
  signedIn,
  tableOf,
  toFeatureRow,
  visibleRows,
  withReferences,
} from "./context";
import {
  isCalledOff,
  cartOf,
  childrenOf,
  columnLabel,
  defaultsOf,
  isCreateField,
  isFixed,
  referencesOf,
} from "./define";
import { claimSlot } from "./free-times";
import { isStaffOnly, personColumnOf } from "./people";
import { claimPictures, withPictures } from "./pictures";
import { winnersAmong } from "./read";
import { blankToNull, columnSchema } from "./schema";
import { slotOf } from "./slots";
import { oncePerUserName } from "./tables";

type Values = Record<string, unknown>;

const listed = (values: readonly string[]): string =>
  values.length === 0 ? "nothing" : values.join(", ");

/**
 * The values of a request, each checked against its column.
 *
 * @throws A 400 that names the field, for an unknown, missing or wrong value.
 */
export const parseFeatureValues = (
  { columns, name }: ResolvedFeatureTable,
  input: Values,
  {
    fields,
    partial,
    today,
  }: { fields: readonly string[]; partial: boolean; today: string },
): Values => {
  for (const key of Object.keys(input)) {
    if (fields.includes(key)) continue;
    throw new FeatureError(
      400,
      `"${key}" can’t be set here. ${name} takes: ${listed(fields)}.`,
      key,
    );
  }

  const values: Values = {};
  for (const key of fields) {
    if (partial && !(key in input)) continue;
    const column = columns[key];
    const value = column.optional ? blankToNull(input[key]) : input[key];
    // The only address a picture may keep is its own: the caller took those out.
    if (column.kind === "image" && typeof value === "string") {
      throw new FeatureError(
        400,
        `${columnLabel(key, column)}: choose a picture.`,
        key,
      );
    }
    const parsed = columnSchema(key, column, today).safeParse(value);
    if (!parsed.success) {
      throw new FeatureError(
        400,
        parsed.error.issues[0]?.message ??
          `${columnLabel(key, column)} is wrong.`,
        key,
      );
    }
    values[key] =
      column.kind === "datetime" && typeof parsed.data === "string"
        ? new Date(parsed.data)
        : (parsed.data ?? null);
  }

  return values;
};

/**
 * The columns the viewer may change with `update`. `fields` limits the members
 * it names, and staff only where nobody else may.
 */
export const updateFieldsOf = (
  table: ResolvedFeatureTable,
  staff: boolean,
): string[] =>
  Object.entries(table.columns)
    .filter(([key, column]) =>
      table.update.fields && (!staff || isStaffOnly(table.update))
        ? table.update.fields.includes(key)
        : // The buttons of a `steps` column change it, one step at a time.
          !column.computed &&
          !isFixed(column) &&
          // A coach fills in the result like staff would, a member's own row
          // stays what its form asks for.
          (((staff || table.update.by === "staff") && !column.steps) ||
            isCreateField(table, key, column)),
    )
    .map(([key]) => key);

const transaction = async <Result>(
  scope: FeatureScope,
  run: (scope: FeatureScope) => Promise<Result>,
): Promise<Result> =>
  await scope.db.transaction(async tx => await run({ ...scope, db: tx }));

/**
 * Holds `oncePerUser: "contest"`: one row for everything the parent's column
 * points at, which no constraint can say. The member's requests for it wait
 * for each other until the transaction ends.
 */
const claimOnce = async (
  scope: FeatureScope,
  name: string,
  {
    exceptId,
    key,
    parent,
  }: { exceptId: number | undefined; key: string; parent: AnyFeatureRow },
): Promise<void> => {
  const { pg, table } = tableOf(scope, name);
  const { oncePerUser, table: target = "" } = table.columns[key];
  const { viewer } = scope;
  if (!viewer || typeof oncePerUser !== "string") return;
  const shared = parent[oncePerUser] as number;
  await scope.db.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`${getTableName(pg)}.${key}:${String(viewer.id)}:${String(shared)}`}))`,
  );
  const parentPg = alias(tableOf(scope, target).pg, "chosen") as FeaturePgTable;
  const taken = await scope.db
    .select({ id: pg.id })
    .from(pg)
    .innerJoin(parentPg, eq(pg[key], parentPg.id))
    .where(
      and(
        eq(pg.userId, viewer.id),
        eq(parentPg[oncePerUser], shared),
        exceptId === undefined ? undefined : ne(pg.id, exceptId),
      ),
    )
    .limit(1);
  if (taken.length > 0) throw new FeatureError(409, ALREADY_DONE, key);
};

/**
 * Loads the rows new references point at, and takes a place where there is a
 * limit: the parent stays locked until the transaction ends, so the count
 * can't change under it, and neither can what a condition reads.
 */
const claimReferences = async (
  scope: FeatureScope,
  name: string,
  values: Values,
  /** The row that is edited, and the references it keeps. */
  edited?: { id: number; kept: readonly string[] },
): Promise<Record<string, AnyFeatureRow>> => {
  const { table } = tableOf(scope, name);
  const exceptId = edited?.id;
  const parents: Record<string, AnyFeatureRow> = {};

  for (const { column, key, table: target } of referencesOf(table)) {
    const id = values[key];
    if (typeof id !== "number") continue;
    const parent = tableOf(scope, target).pg;
    const query = scope.db
      .select()
      .from(parent)
      .where(
        and(
          eq(parent.id, id),
          // Knowing a code is all it takes to use it.
          column.by === undefined
            ? visibleRows(scope, target, parent)
            : undefined,
        ),
      );
    // One after another, in the order of the columns, so two requests can't
    // each hold what the other waits for.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    const [found] = await (column.maxRows !== undefined
      ? query.for("update")
      : (table.create.if ?? table.check ?? column.where ?? column.until)
        ? query.for("share")
        : query);
    if (!found) {
      throw new FeatureError(
        404,
        `${columnLabel(key, column)}: this one is no longer available.`,
        key,
      );
    }
    const row = toFeatureRow(found);
    parents[key] = row;
    // Only how many places it takes has changed.
    if (edited?.kept.includes(key)) {
      await claimPlaces(scope, name, { exceptId, key, parent: row, values });
      continue;
    }
    if (
      column.own &&
      !scope.viewer?.staff &&
      (!scope.viewer || row.userId !== scope.viewer.id)
    ) {
      throw new FeatureError(
        403,
        `${columnLabel(key, column)}: choose one of your own.`,
        key,
      );
    }
    if (column.own === false && row.userId === scope.viewer?.id) {
      throw new FeatureError(
        409,
        `${columnLabel(key, column)}: choose somebody else’s.`,
        key,
      );
    }
    if (!isAvailable(column, row) || hasEnded(scope, column, row)) {
      throw new FeatureError(
        409,
        unavailableMessage(scope, key, column, row),
        key,
      );
    }
    if (column.needs && !(await ownedAmong(scope, column, [id])).has(id)) {
      throw new FeatureError(409, needsMessage(column.needs.in), key);
    }
    if (typeof column.oncePerUser === "string") {
      await claimOnce(scope, name, { exceptId, key, parent: row });
    }

    await claimPlaces(scope, name, { exceptId, key, parent: row, values });
  }

  return parents;
};

/**
 * Refuses a vote, or taking one back, once the contest has its winner: the
 * rows that decide the order of a table another one names a `winner` of.
 */
const claimUndecided = async (
  scope: FeatureScope,
  name: string,
  row: Readonly<Record<string, unknown>>,
): Promise<void> => {
  const { table } = tableOf(scope, name);
  const contests = referencesOf(table).flatMap(({ key, table: target }) => {
    const entry = row[key] as AnyFeatureRow | null | undefined;
    const entries = tableOf(scope, target).table;
    if (!entry || entries.order.by !== name) return [];

    return winnersAmong(scope.feature, target).flatMap(contest => {
      const id = entry[contest.key];
      const of = referencesOf(entries).find(({ key }) => key === contest.key);

      return typeof id === "number" && of
        ? [{ id, table: of.table, when: contest.when }]
        : [];
    });
  });

  for (const contest of contests) {
    const { pg } = tableOf(scope, contest.table);
    // Held until the end, so a contest can't close under the vote.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    const [found] = await scope.db
      .select()
      .from(pg)
      .where(eq(pg.id, contest.id))
      .for("share");
    if (
      found &&
      isAvailable({ where: contest.when as RefWhere }, toFeatureRow(found))
    ) {
      throw new FeatureError(409, "This is already decided.");
    }
  }
};

/** Turns what the database refuses into the sentence a member reads. */
const explainConstraint = (
  scope: FeatureScope,
  name: string,
  error: unknown,
): never => {
  const { pg, table } = tableOf(scope, name);
  const pgName = getTableName(pg);

  if (pgErrorCode(error) === PG_ERROR_CODES.uniqueViolation) {
    const constraint = pgConstraintName(error) ?? "";
    const matches = (candidate: string) =>
      constraint === candidate.slice(0, 63);
    for (const [key, column] of Object.entries(table.columns)) {
      if (matches(oncePerUserName(pgName, key))) {
        const person = personColumnOf(table);
        throw person === undefined
          ? new FeatureError(409, ALREADY_DONE, key)
          : new FeatureError(
              409,
              `${columnLabel(person, table.columns[person])}: already in there.`,
              person,
            );
      }
      if (matches(`${pgName}_${key}_key`)) {
        throw new FeatureError(
          409,
          `${columnLabel(key, column)} is already taken.`,
          key,
        );
      }
    }
    const labels = table.unique.map(key =>
      key === "user" ? "member" : columnLabel(key, table.columns[key]),
    );
    throw new FeatureError(
      409,
      `There’s already one with the same ${labels.join(" and ").toLowerCase()}.`,
    );
  }
  if (pgErrorCode(error) === PG_ERROR_CODES.deadlock) {
    throw new FeatureError(409, "Somebody changed this just now. Try again.");
  }
  if (isPgReferenceViolation(error)) {
    const keepers = childrenOf(scope.feature, name)
      .filter(({ column }) => column.onDelete === "restrict")
      .map(child => child.table.name);
    throw new FeatureError(
      409,
      `This can’t be deleted while it has ${listed(keepers)}.`,
    );
  }
  throw error;
};

const guarded = async <Result>(
  scope: FeatureScope,
  name: string,
  run: (scope: FeatureScope) => Promise<Result>,
  { guests = false }: { guests?: boolean } = {},
): Promise<Result> => {
  if (!guests) signedIn(scope);
  try {
    return await transaction(scope, run);
  } catch (error) {
    if (error instanceof FeatureError) throw error;

    return explainConstraint(scope, name, error);
  }
};

/** The columns a request may fill when it adds a row. */
export const createFieldsOf = (table: ResolvedFeatureTable): string[] =>
  Object.entries(table.columns)
    .filter(([key, column]) => isCreateField(table, key, column))
    .map(([key]) => key);

/** What was neither sent nor has a default is saved empty. */
const blankRow = ({ columns }: ResolvedFeatureTable): Record<string, null> =>
  Object.fromEntries(Object.keys(columns).map(key => [key, null]));

/** Turns what a form sends into what is stored: pictures, codes and the cart. */
const claimTyped = async (
  scope: FeatureScope,
  name: string,
  parsed: Values,
): Promise<Values> => {
  const values = await resolveTyped(
    scope,
    name,
    await claimPictures(scope, name, parsed),
  );
  const cart = cartOf(tableOf(scope, name).table);

  return cart && cart.key in values
    ? {
        ...values,
        [cart.key]: await claimCart(scope, name, values[cart.key], {
          take: true,
        }),
      }
    : values;
};

/** What a row has that nobody has to decide about. */
const approvedValues = ({ columns }: ResolvedFeatureTable): Values =>
  Object.fromEntries(
    Object.entries(columns).flatMap(([key, { decision, steps = [] }]) =>
      decision ? [[key, steps[1]]] : [],
    ),
  );

/** Approves right away what a `decision({ when })` does not ask about. */
const decidedValues = (
  table: ResolvedFeatureTable,
  parents: Readonly<Record<string, AnyFeatureRow>>,
): Values =>
  Object.fromEntries(
    Object.entries(table.columns).flatMap(([key, { decision, steps = [] }]) =>
      decision?.when !== undefined &&
      (decision.when === false ||
        !Object.entries(decision.when).every(
          ([reference, where]) =>
            parents[reference] && isAvailable({ where }, parents[reference]),
        ))
        ? [[key, steps[1]]]
        : [],
    ),
  );

/**
 * Refuses a `member()` column that names nobody: an account that is deleted or
 * about to be, or an id that was made up.
 */
const claimMembers = async (
  scope: FeatureScope,
  name: string,
  values: Values,
): Promise<void> => {
  const { table } = tableOf(scope, name);
  for (const [key, column] of Object.entries(table.columns)) {
    const id = values[key];
    if (column.kind !== "member" || typeof id !== "number") continue;
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    const [found] = await scope.db
      .select({ id: core_users.id })
      .from(core_users)
      .where(eq(core_users.id, id));
    if (found) continue;
    throw new FeatureError(
      404,
      `${columnLabel(key, column)}: this member no longer exists.`,
      key,
    );
  }
};

/** Adds a row as the viewer, or for a guest where `create` is `everyone`. */
export const createFeatureRow = async (
  scope: FeatureScope,
  name: string,
  input: Values,
): Promise<{ id: number }> => {
  const { pg, table } = tableOf(scope, name);

  const add = async (tx: FeatureScope) => {
    if (
      table.create.by === "staff" &&
      !tx.viewer?.staff &&
      !mayBeAmong(tx, table.create)
    ) {
      throw new FeatureError(403, "You can’t do this.");
    }
    const defaults = defaultsOf(table);
    const values = {
      ...defaults,
      ...(await claimTyped(
        tx,
        name,
        parseFeatureValues(
          table,
          // A switch nobody touched is off, not missing.
          {
            ...Object.fromEntries(
              createFieldsOf(table).flatMap(key =>
                key in defaults ? [[key, defaults[key]]] : [],
              ),
            ),
            ...input,
          },
          { fields: createFieldsOf(table), partial: false, today: tx.today },
        ),
      )),
    };
    const parents = await claimReferences(tx, name, values);
    await claimMembers(tx, name, values);
    Object.assign(values, decidedValues(table, parents));
    await claimUndecided(tx, name, parents);
    const userId = tx.viewer?.id ?? null;
    Object.assign(
      values,
      computedValues(tx, name, {
        ...blankRow(table),
        ...toFeatureRow(values),
        ...parents,
        createdAt: new Date().toISOString(),
        id: 0,
        userId,
      }),
    );
    await claimTime(tx, name, values);
    await claimSlot(tx, name, { ...values, ...parents });
    const refusal = createRefusalOf(
      tx,
      name,
      {},
      {
        ...blankRow(table),
        ...toFeatureRow(values),
        ...parents,
      },
    );
    if (refusal) throw refusal;

    const [created] = await tx.db
      .insert(pg)
      .values({ ...values, userId })
      .returning({ id: pg.id });
    const id = created.id as number;

    if (table.authorJoins !== undefined && userId !== null) {
      const joined = tableOf(tx, table.authorJoins);
      const reference = referencesOf(joined.table).find(
        entry => entry.table === name,
      );
      if (reference) {
        const person = personColumnOf(joined.table);
        await tx.db.insert(joined.pg).values({
          ...defaultsOf(joined.table),
          ...approvedValues(joined.table),
          ...(person === undefined ? {} : { [person]: userId }),
          [reference.key]: id,
          userId,
        });
      }
    }

    return { id };
  };

  return await guarded(scope, name, add, { guests: table.guests });
};

/** Locks a row the viewer may see, its references loaded. */
const lockRow = async (
  scope: FeatureScope,
  name: string,
  id: number,
  rule: Pick<ResolvedRule, "by" | "if" | "people">,
  lock: "share" | "update" = "share",
): Promise<AnyFeatureRow> => {
  const { pg, table } = tableOf(scope, name);
  const [found] = await scope.db
    .select()
    .from(pg)
    .where(and(eq(pg.id, id), visibleRows(scope, name, pg)))
    .for("update");
  if (!found) {
    throw new FeatureError(404, "This no longer exists. Refresh the page.");
  }
  const [row] = await withReferences(scope, name, [toFeatureRow(found)], {
    lock:
      lock === "update" || rule.if !== undefined || table.check !== undefined
        ? lock
        : undefined,
  });
  const refusal = refusalOf(scope, name, rule, row);
  if (refusal) throw refusal;

  return row;
};

const sameValue = (stored: unknown, sent: unknown): boolean =>
  stored === sent ||
  (typeof stored === "string" &&
    typeof sent === "string" &&
    Number.isFinite(Date.parse(stored)) &&
    stored.includes("T") &&
    Date.parse(stored) === Date.parse(sent));

/** Changes the columns in `input`, and only those. Returns the row as it was. */
export const updateFeatureRow = async (
  scope: FeatureScope,
  name: string,
  id: number,
  input: Values,
): Promise<AnyFeatureRow> =>
  await guarded(scope, name, async tx => {
    const { pg, table } = tableOf(tx, name);
    const row = await lockRow(tx, name, id, table.update);
    // The form sends back the address of a picture it did not change.
    const [shown] = await withPictures(tx, name, [row]);
    const stored = Object.fromEntries(
      Object.entries(shown).map(([key, value]) => [
        key,
        table.columns[key]?.kind === "ref"
          ? ((value as AnyFeatureRow | null)?.id ?? null)
          : value,
      ]),
    );
    // What stays the same is not checked again: a past date was fine then.
    const changed = Object.fromEntries(
      Object.entries(input).filter(
        ([key, value]) =>
          !(key in table.columns && sameValue(stored[key], value)),
      ),
    );
    const values = await claimPictures(
      tx,
      name,
      parseFeatureValues(table, changed, {
        fields: updateFieldsOf(table, tx.viewer?.staff === true),
        partial: true,
        today: tx.today,
      }),
    );
    if (Object.keys(values).length > 0) {
      await claimMembers(tx, name, values);
      // More people in the same booking need places too.
      const kept = Object.fromEntries(
        referencesOf(table).flatMap(({ column, key }) =>
          column.count !== undefined &&
          column.count in values &&
          !(key in values)
            ? [[key, (row[key] as AnyFeatureRow | null)?.id]]
            : [],
        ),
      );
      const counted = Object.fromEntries(
        referencesOf(table).flatMap(({ column: { count } }) =>
          count === undefined ? [] : [[count, row[count]]],
        ),
      );
      const parents = await claimReferences(
        tx,
        name,
        { ...counted, ...kept, ...values },
        { id, kept: Object.keys(kept) },
      );
      const after = {
        ...row,
        ...toFeatureRow(values),
        ...parents,
        createdAt: row.createdAt,
        id,
        userId: row.userId,
      };
      // A new status is no new price.
      const isReworked = Object.keys(values).some(key =>
        isCreateField(table, key, table.columns[key]),
      );
      if (isReworked) {
        const computed = computedValues(tx, name, after, {
          changed: Object.keys(values),
        });
        Object.assign(values, computed);
        Object.assign(after, computed);
      }
      const { noOverlap } = table;
      if (
        noOverlap &&
        [noOverlap.from, noOverlap.per, noOverlap.to].some(
          key => key !== undefined && key in values,
        )
      ) {
        await claimTime(tx, name, after, id);
      }
      const slot = slotOf(table);
      const isBooked =
        slot !== undefined &&
        (isCalledOff(table, row) ||
          [slot.key, slot.rule.per, ...String(slot.rule.lasts).split(".")].some(
            key => key !== undefined && key in values,
          ));
      if (isBooked) await claimSlot(tx, name, after, id);
      await claimUndecided(tx, name, row);
      await claimUndecided(tx, name, after);
      const moves = referencesOf(table).some(({ key }) => key in values);
      const refusal =
        (moves ? moveRefusalOf(tx, name, row, after) : null) ??
        checkRefusalOf(tx, name, after);
      if (refusal) throw refusal;
      await tx.db.update(pg).set(values).where(eq(pg.id, id));
      await moveClaims(tx, name, row, after);
    }

    return row;
  });

/** Values from a declaration, as the database takes them. */
const storedValues = (table: ResolvedFeatureTable, values: object): Values =>
  Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      key,
      table.columns[key]?.kind === "datetime" && typeof value === "string"
        ? new Date(value)
        : (value as unknown),
    ]),
  );

/** The reference rows of a table share, for what an action does to the others. */
const sharedReference = (
  table: ResolvedFeatureTable,
  also: FeatureEffects,
): string | undefined => {
  const keys = referencesOf(table).map(({ key }) => key);

  return keys.find(key => key in also) ?? keys.at(0);
};

/**
 * The references an action's `also` changes, or whose other rows it does.
 * They are locked before the row itself, so two actions on rows of the same
 * parent run one after the other, and the second sees what the first did.
 */
const lockForEffects = async (
  scope: FeatureScope,
  name: string,
  id: number,
  also: FeatureEffects,
): Promise<boolean> => {
  const { pg, table } = tableOf(scope, name);
  const shared = name in also ? sharedReference(table, also) : undefined;
  const references = referencesOf(table).filter(
    ({ key }) => key in also || key === shared,
  );
  if (references.length === 0) return false;
  const [row] = await scope.db
    .select()
    .from(pg)
    .where(and(eq(pg.id, id), visibleRows(scope, name, pg)));
  for (const { key, table: target } of references) {
    const parent = tableOf(scope, target).pg;
    const parentId: unknown = row?.[key];
    if (typeof parentId !== "number") continue;
    // In the order of the columns, which is the same for everybody.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    await scope.db
      .select({ id: parent.id })
      .from(parent)
      .where(eq(parent.id, parentId))
      .for("update");
  }

  return true;
};

/** What an action's `also` changes, after the row itself. */
const runEffects = async (
  scope: FeatureScope,
  name: string,
  row: AnyFeatureRow,
  also: FeatureEffects,
): Promise<void> => {
  const { pg, table } = tableOf(scope, name);
  const referredId = (key: string | undefined): number | undefined =>
    key === undefined ? undefined : (row[key] as AnyFeatureRow | null)?.id;

  for (const [target, effect] of Object.entries(also)) {
    const reference = referencesOf(table).find(({ key }) => key === target);
    if (reference) {
      const id = referredId(target);
      const parent = tableOf(scope, reference.table);
      if (id === undefined) continue;
      // One connection: a transaction runs its queries one by one anyway.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      await scope.db
        .update(parent.pg)
        .set(storedValues(parent.table, effect))
        .where(eq(parent.pg.id, id));
      continue;
    }

    const { set, where = {} } = effect as FeatureEffect<Values>;
    const rows = tableOf(scope, target);
    const related = ((): SQL | undefined => {
      if (target === name) {
        const key = sharedReference(table, also);
        const id = referredId(key);

        return key === undefined || id === undefined
          ? undefined
          : and(eq(pg[key], id), ne(pg.id, row.id));
      }
      const child = childrenOf(scope.feature, name).find(
        entry => entry.table.name === target,
      );

      return child && eq(rows.pg[child.key], row.id);
    })();
    if (!related) continue;
    const ids = await scope.db
      .select({ id: rows.pg.id })
      .from(rows.pg)
      .where(
        and(
          related,
          ...Object.entries(where).map(
            ([key, value]) =>
              sql`${rows.pg[key]} is not distinct from ${value}`,
          ),
        ),
      )
      .orderBy(rows.pg.id)
      .for("update");
    if (ids.length === 0) continue;
    scope.touched?.push(
      ...ids.map(({ id }) => ({ id: Number(id), table: target })),
    );
    await scope.db
      .update(rows.pg)
      .set(storedValues(rows.table, set))
      .where(
        inArray(
          rows.pg.id,
          ids.map(({ id }) => id),
        ),
      );
  }
};

/** Runs one of the table's named actions on a row. Returns the row as it was. */
export const runFeatureAction = async (
  scope: FeatureScope,
  name: string,
  id: number,
  actionName: string,
): Promise<AnyFeatureRow> =>
  await guarded(scope, name, async tx => {
    const { pg, table } = tableOf(tx, name);
    const action = table.actions[actionName];
    const also = action.also ?? {};
    const locks = await lockForEffects(tx, name, id, also);
    const row = await lockRow(tx, name, id, action, locks ? "update" : "share");
    const values =
      typeof action.set === "function"
        ? action.set(guardArgs(tx, signedIn(tx), row))
        : action.set;
    await tx.db
      .update(pg)
      .set(storedValues(table, values))
      .where(eq(pg.id, id));
    await moveClaims(tx, name, row, { ...row, ...values });
    await runEffects(tx, name, row, also);

    return row;
  });

/** Deletes a row, and the rows that refer to it. Returns the row as it was. */
export const removeFeatureRow = async (
  scope: FeatureScope,
  name: string,
  id: number,
): Promise<AnyFeatureRow> =>
  await guarded(scope, name, async tx => {
    const { pg, table } = tableOf(tx, name);
    const row = await lockRow(tx, name, id, table.remove);
    await claimUndecided(tx, name, row);
    await moveClaims(tx, name, row, null);
    await tx.db.delete(pg).where(eq(pg.id, id));

    return row;
  });
