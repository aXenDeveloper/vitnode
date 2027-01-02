import type { ColumnSpec } from "@/features/columns";
import type {
  FeatureActor,
  ResolvedFeature,
  ResolvedFeatureTable,
  ResolvedPeople,
  ResolvedReader,
  ResolvedRule,
} from "@/features/define";

import {
  cartOf,
  childrenOf,
  columnLabel,
  isCreateField,
  isFixed,
  referencesOf,
} from "@/features/define";
import {
  ADDED_NOTIFICATION,
  answererOf,
  notificationSubject,
  STATUS_NOTIFICATION,
} from "@/features/notify";
import {
  isStaffOnly,
  namedColumns,
  peopleSources,
  personColumnOf,
} from "@/features/people";
import {
  FEATURE_PERMISSION,
  featureItemType,
  FEATURES_PLUGIN_ID,
} from "@/features/plugin-id";
import {
  addDays,
  dayLimits,
  daysAhead,
  isClosed,
  todayIn,
} from "@/features/schema";
import { slotOf } from "@/features/slots";

import type { Visitor } from "./api.server";
import type { TrialAnswer, TrialFindings, TrialLine } from "./findings";
import type {
  FeatureRows,
  GivenRow,
  StoredRow,
  TrialRow,
} from "./linked-features.server";
import type { ModeratorRole } from "./moderators.server";
import type { Member, TrialPeople } from "./people.server";

import {
  tryCart,
  tryCodes,
  tryComputed,
  tryNeeds,
  tryOverlap,
  trySlots,
} from "./booked-features.server";
import { columnValue, inOrder, otherValue, rowValues } from "./feature-values";
import { listed, messageOf, TrialSkipped } from "./findings";
import { tryLeaving } from "./leaving-features.server";
import {
  tryClears,
  tryEffects,
  tryOncePerGroup,
  tryOwn,
  tryPages,
  tryPictures,
  tryRatings,
  trySorts,
  tryWinner,
} from "./linked-features.server";
import {
  nameOf,
  tryBelonging,
  tryElsewhere,
  tryFilters,
  tryReadElsewhere,
} from "./people-features.server";
import { CORE, Member as SignedUp } from "./people.server";

/** How many there are of what the trial orders. */
const IN_STOCK = 50;

/** Filling a parent with more rows than this takes longer than it tells. */
const MAX_ROWS_TO_FILL = 12;

/** Made-up rows tried where no two may be alike. */
const MAX_ATTEMPTS = 4;
/** A condition may refuse some days, such as Mondays. The days of a week. */
const MAX_DAYS = 7;
/** Further ahead a day a column closes is not looked for. */
const MAX_DAYS_AHEAD = 60;
/** Other options of one choice that a parent is tried with. */
const MAX_STATES = 4;
/** References a condition is tried with, each in its other states. */
const MAX_PARENTS = 2;
const PAST_DAYS = 3;
/** A day or a moment that is over, for conditions such as "until it starts". */
const PAST: Partial<Record<ColumnSpec["kind"], () => string>> = {
  date: () => past().slice(0, 10),
  datetime: () => past(),
};
const past = (): string =>
  new Date(Date.now() - PAST_DAYS * 86_400_000).toISOString();
/** Ways to a state of a row, before an action counts as out of reach. */
const MAX_WAYS = 8;
const NOT_TRIED = "not tried: ";

const WRONG_VALUE = [400];
const CREATED = [201];
const DONE = [204];
const GUEST_REFUSED = [401];
/** A row somebody may not even see answers as if it did not exist. */
const REFUSED = [403, 404];
const CONFLICT = [409];

const ordinal = (value: number): string => {
  const tens = value % 100;
  const suffix =
    tens > 10 && tens < 14
      ? "th"
      : (["th", "st", "nd", "rd"][value % 10] ?? "th");

  return `${String(value)}${suffix}`;
};

/** What a row belongs to, and what that belongs to. */
const ancestorsOf = ({ parents }: TrialRow): TrialRow[] =>
  parents.flatMap(parent => [parent, ...ancestorsOf(parent)]);

/** What a form may leave out, and a condition may still ask for. */
const optionalTexts = ({ columns }: ResolvedFeatureTable): string[] =>
  Object.keys(columns).filter(
    key => columns[key].kind === "text" && columns[key].optional,
  );

const withAncestors = (rows: readonly TrialRow[]): TrialRow[] =>
  rows.flatMap(row => [row, ...ancestorsOf(row)]);

const quoted = (answer: TrialAnswer): string => `"${messageOf(answer)}"`;

/** Tries one feature as its declaration says it behaves. */
class FeatureTrial implements FeatureRows {
  constructor({
    feature,
    findings,
    people,
    timeZone,
  }: {
    feature: ResolvedFeature;
    findings: TrialFindings;
    people: TrialPeople;
    timeZone: string;
  }) {
    this.feature = feature;
    this.findings = findings;
    this.people = people;
    this.timeZone = timeZone;
  }
  readonly feature: ResolvedFeature;
  readonly findings: TrialFindings;
  readonly people: TrialPeople;
  readonly timeZone: string;
  /** Who has the row that another table needs, by what it is about. */
  private readonly holders = new Map<string, Member[]>();
  /** Whom each `member()` column got last. */
  private readonly named = new Map<string, Member>();
  /** Everybody the trial put somewhere, by table and the row it is about. */
  private readonly placed = new Map<string, Set<Member>>();
  /** The tables somebody is being added to right now. */
  private readonly joining = new Set<string>();
  private peopleColumns: Set<string> | undefined;
  private peopleTables: Set<string> | undefined;
  /** What the trial orders, by table. */
  private readonly products = new Map<string, TrialRow>();
  /** Whether somebody who may not do something was refused, and never let in. */
  private refusals = 0;
  private round = 0;
  private staffMember: Member | undefined;
  /** Who the trial chose in `member()` columns, by id. */
  private readonly subjects = new Map<number, Member>();

  path({ name }: ResolvedFeatureTable, rest = ""): string {
    return `${FEATURES_PLUGIN_ID}/${this.feature.name}/${name}${rest}`;
  }

  /** Somebody who may manage this feature, by the permission a role can have. */
  async staff(): Promise<Member> {
    if (!this.staffMember || !this.people.hasWritesLeft(this.staffMember)) {
      this.staffMember = await this.people.join({
        grants: [
          {
            module: this.feature.name,
            permission: FEATURE_PERMISSION,
            plugin: FEATURES_PLUGIN_ID,
          },
        ],
      });
    }

    return this.staffMember;
  }

  /** A member who wrote none of the rows, and belongs to none of them. */
  async outsider(
    rows: readonly TrialRow[],
    busy: readonly Member[] = [],
  ): Promise<Member> {
    const around = withAncestors(rows);

    return this.somebodyBut([
      ...busy,
      ...rows.map(({ owner }) => owner),
      ...(this.names.size === 0 ? [] : around.map(({ owner }) => owner)),
      ...around.flatMap(row => this.namedIn(row)),
      ...[...this.names].flatMap(table => [
        ...(this.placed.get(table) ?? []),
        ...around.flatMap(({ id }) => [
          ...(this.placed.get(`${table}:${String(id)}`) ?? []),
        ]),
      ]),
    ]);
  }

  private async somebodyBut(known: readonly Member[]): Promise<Member> {
    const others = new Set(known);
    const members = await this.people.take(others.size + 1);

    return members.find(member => !others.has(member)) ?? members[0];
  }

  /** Who the `member()` columns of a row name. */
  namedIn({ table, values }: TrialRow): Member[] {
    return Object.keys(table.columns).flatMap(key => {
      const subject =
        table.columns[key].kind === "member"
          ? this.subjects.get(Number(values[key]))
          : undefined;

      return subject ? [subject] : [];
    });
  }

  /** The row that a rule's people are about, from one that has these parents. */
  private static reached(
    at: readonly string[],
    table: ResolvedFeatureTable,
    row: { parents: readonly TrialRow[]; self?: TrialRow },
  ): TrialRow | undefined {
    const [key, ...rest] = at;
    if (key === undefined) return row.self;
    const parent = row.parents.find(
      ({ table: { name } }) => name === table.columns[key].table,
    );

    return rest.length === 0 || !parent
      ? parent
      : FeatureTrial.reached(rest, parent.table, parent);
  }

  /**
   * Somebody a rule names for a row with these parents, who joins for it if
   * nobody has. `busy` are those who can't, such as who did it already.
   */
  async insider(
    person: ResolvedPeople,
    table: ResolvedFeatureTable,
    row: { parents: readonly TrialRow[]; self?: TrialRow },
    busy: ReadonlySet<Member> = new Set(),
  ): Promise<Member | undefined> {
    const at = person.kind === "column" ? [] : person.at;
    const about = at && FeatureTrial.reached(at, table, row);
    const belonging =
      person.kind === "table"
        ? this.feature.tables.get(person.table)
        : undefined;
    const column = person.kind === "column" ? person.key : person.column;
    if (column !== undefined) {
      const holder =
        about ?? (belonging ? await this.add(belonging) : undefined);

      return holder
        ? this.subjects.get(Number(holder.values[column]))
        : undefined;
    }
    if (!belonging || (at !== null && !about)) return undefined;
    // Who may only be added by one of them starts with staff.
    if (this.joining.has(belonging.name)) return undefined;
    this.joining.add(belonging.name);
    const added = await this.add(belonging, {
      parents: about ? [about, ...about.parents] : [],
    }).finally(() => this.joining.delete(belonging.name));
    await this.approve(added);
    const [member] = this.namedIn(added);
    const joined = member ?? added.owner;

    return busy.has(joined) ? undefined : joined;
  }

  /** Whether the trial put this member where a rule for the row lets them in. */
  isInside(
    person: Extract<ResolvedPeople, { kind: "table" }>,
    { parents, table }: Pick<TrialRow, "parents" | "table">,
    member: Member,
  ): boolean {
    const about =
      person.at && FeatureTrial.reached(person.at, table, { parents });

    return (
      about !== undefined &&
      about !== null &&
      (this.placed.get(`${person.table}:${String(about.id)}`)?.has(member) ??
        false)
    );
  }

  /** Brings a row that waits for a decision past it. */
  async approve(row: TrialRow): Promise<void> {
    await this.reach(
      row,
      Object.fromEntries(
        Object.entries(row.table.columns).flatMap(
          ([key, { decision, steps = [] }]) =>
            decision ? [[key, steps[1]]] : [],
        ),
      ),
    );
  }

  /** The tables that the rules of this feature take people from. */
  private get names(): Set<string> {
    this.peopleTables ??= new Set(
      peopleSources(this.feature).map(({ table }) => table),
    );

    return this.peopleTables;
  }

  private get columns(): Set<string> {
    this.peopleColumns ??= namedColumns(this.feature);

    return this.peopleColumns;
  }

  private refused(
    answer: TrialAnswer,
    expected: readonly number[],
    who: string,
  ): boolean {
    const isRefused = this.findings.expect(answer, expected, who);
    if (isRefused) this.refusals += 1;

    return isRefused;
  }

  /** New values for a row, and the parents it refers to, added first. */
  async prepare(
    table: ResolvedFeatureTable,
    { filled = [], owner, parents: given = [], wanted = {} }: GivenRow = {},
  ): Promise<Pick<TrialRow, "parents" | "values">> {
    const parents: TrialRow[] = [];
    const references: Record<string, unknown> = {};
    for (const { column, key, table: target } of referencesOf(table)) {
      const isOwnTable = target === table.name;
      if (!isCreateField(table, key, column)) continue;
      if (column.by !== undefined && !filled.includes(key) && column.optional) {
        continue;
      }
      const needed =
        !column.optional || table.unique.includes(key) || filled.includes(key);
      if (isOwnTable && !column.optional) {
        throw new TrialSkipped(
          `every row of ${table.name} refers to another one of them`,
        );
      }
      if (!needed) continue;
      const parentTable = this.feature.tables.get(target);
      // One of their own, unless only staff have any.
      const parentOwner =
        column.own && parentTable?.create.by === "member" ? owner : undefined;
      const parent =
        given.find(
          row =>
            row.table.name === target &&
            (parentOwner === undefined || row.owner === parentOwner),
        ) ??
        (parentTable
          ? await this.add(parentTable, {
              owner: parentOwner,
              // A condition may ask for a player and a match of the same team.
              ...((table.create.if ?? table.check)
                ? { parents: withAncestors([...given, ...parents]) }
                : {}),
              wanted: column.where,
            })
          : undefined);
      if (!parent) continue;
      parents.push(parent);
      references[key] =
        column.by === undefined ? parent.id : parent.values[column.by];
      if (column.needs) await this.hold(column, parent, owner);
    }
    const cart = cartOf(table);
    if (cart) {
      const product =
        given.find(row => row.table.name === cart.of) ??
        (await this.product(cart));
      references[cart.key] = [{ id: product.id, quantity: 1 }];
    }
    for (const [key, column] of Object.entries(table.columns)) {
      if (
        column.kind !== "member" ||
        !isCreateField(table, key, column) ||
        (column.optional &&
          !filled.includes(key) &&
          // A rule goes by it, so somebody has to be there.
          !this.columns.has(`${table.name}.${key}`))
      ) {
        continue;
      }
      const latest = this.named.get(`${table.name}.${key}`);
      const subject = await this.somebodyBut([
        ...parents.map(parent => parent.owner),
        ...parents.flatMap(parent => [
          ...(this.placed.get(`${table.name}:${String(parent.id)}`) ?? []),
        ]),
        ...(owner ? [owner] : []),
        // The next team has another coach, who has no say in this one.
        ...(latest ? [latest] : []),
      ]);
      this.named.set(`${table.name}.${key}`, subject);
      this.subjects.set(subject.id, subject);
      references[key] = subject.id;
    }
    const placeColumns = childrenOf(this.feature, table.name).flatMap(
      ({ column }) =>
        typeof column.maxRows === "string" ? [column.maxRows] : [],
    );
    const round = this.round;
    this.round += 1;
    const slot = slotOf(table);
    if (slot && !(slot.key in wanted)) {
      const free = (await this.freeTimes(table, references)).flat();
      // The furthest ahead, which can still be cancelled.
      const time = free.at(-1 - (round % Math.max(1, free.length)));
      if (time === undefined) {
        throw new TrialSkipped(`${table.name} has no free time`);
      }
      references[slot.key] = time;
    }

    return {
      parents,
      values: {
        ...rowValues(table, {
          placeColumns,
          round,
          timeZone: this.timeZone,
          wanted: {
            ...Object.fromEntries(
              filled.flatMap(key =>
                table.columns[key].kind === "text"
                  ? [
                      [
                        key,
                        columnValue(table.columns[key], {
                          round,
                          timeZone: this.timeZone,
                        }),
                      ],
                    ]
                  : [],
              ),
            ),
            ...wanted,
          },
        }),
        ...references,
      },
    };
  }

  /** The free times of a table with a `slot()`, by day, as its form gets them. */
  async freeTimes(
    table: ResolvedFeatureTable,
    values: Readonly<Record<string, unknown>>,
  ): Promise<string[][]> {
    const query = new URLSearchParams(
      Object.entries(values).flatMap(([key, value]) =>
        typeof value === "number" ? [[key, String(value)]] : [],
      ),
    );
    const staff = await this.staff();
    const answer = await staff.send(
      "GET",
      this.path(table, `/times?${query.toString()}`),
    );
    if (!this.findings.expect(answer, [200], "staff")) {
      throw new TrialSkipped(`the free times of ${table.name} can't be read`);
    }

    return Object.values(
      (answer.body as { days: Record<string, string[]> }).days,
    );
  }

  /** Something to order, with enough of it for every order of the trial. */
  async product({
    column: { stock, where },
    of,
  }: NonNullable<ReturnType<typeof cartOf>>): Promise<TrialRow> {
    const known = this.products.get(of);
    if (known) return known;
    const table = this.feature.tables.get(of);
    if (!table) throw new TrialSkipped(`there is no ${of}`);
    const product = await this.add(table, {
      wanted: {
        ...where,
        ...(stock === undefined
          ? {}
          : {
              [stock]: Math.min(IN_STOCK, table.columns[stock].max ?? IN_STOCK),
            }),
      },
    });
    this.products.set(of, product);

    return product;
  }

  /** Gives a member the row that `ref(…, { needs })` asks for, such as an order. */
  private async hold(
    { needs }: Pick<ColumnSpec, "needs">,
    parent: TrialRow,
    owner?: Member,
  ): Promise<void> {
    const key = `${parent.table.name}:${String(parent.id)}`;
    const holders = this.holders.get(key) ?? [];
    if (owner ? holders.includes(owner) : holders.length > 0) return;
    const table = this.feature.tables.get(needs?.in ?? "");
    if (!table) return;
    const row = await this.add(table, {
      owner: owner ?? (await this.outsider([parent])),
      parents: [parent],
      wanted: needs?.where,
    });
    await this.reach(row, needs?.where ?? {});
    this.holders.set(key, [...holders, row.owner]);
  }

  /** Brings a row to these values, by its buttons or as staff. */
  private async reach(
    { id, table }: TrialRow,
    wanted: Readonly<Record<string, unknown>>,
  ): Promise<void> {
    for (const [key, value] of Object.entries(wanted)) {
      const column = table.columns[key];
      const staff = await this.staff();
      const step = table.steps.find(entry => entry.key === key);
      const at = column.steps?.indexOf(String(value)) ?? -1;
      if (step && at > 0) {
        for (const action of step.actions.slice(0, at)) {
          await staff.send(
            "POST",
            this.path(table, `/${String(id)}/${action}`),
          );
        }
      } else if (!step && !isCreateField(table, key, column)) {
        await staff.send("PATCH", this.path(table, `/${String(id)}`), {
          [key]: value,
        });
      }
    }
  }

  /** Who may add a row under these parents. */
  async author(
    table: ResolvedFeatureTable,
    parents: readonly TrialRow[],
  ): Promise<Member> {
    const { create } = table;
    if (isStaffOnly(create)) return this.staff();
    const own = referencesOf(table).find(({ column }) => column.own)?.table;
    const chosen = parents.find(({ table: { name } }) => name === own);
    if (chosen) return chosen.owner;
    if (create.by === "parentOwner" && parents[0]) return parents[0].owner;
    const needing = referencesOf(table).find(({ column }) => column.needs);
    const about = parents.find(row => row.table.name === needing?.table);
    const holder =
      about &&
      this.holders.get(`${about.table.name}:${String(about.id)}`)?.at(-1);
    if (needing && holder) return holder;
    if (create.by !== "member") {
      const busy = new Set(
        parents.flatMap(({ id }) => [
          ...(this.placed.get(`${table.name}:${String(id)}`) ?? []),
        ]),
      );
      for (const person of create.people ?? []) {
        const member = await this.insider(person, table, { parents }, busy);
        if (member) return member;
      }

      return this.staff();
    }

    // Not the author of the parent, who may be in it from the start, and where
    // everybody has one row, nobody the trial gave theirs.
    return this.outsider(
      parents,
      table.unique.length > 0 && table.unique.every(key => key === "user")
        ? [...(this.placed.get(table.name) ?? [])]
        : [],
    );
  }

  /** Sends the form that adds a row, with a picture where it has to have one. */
  async send(
    visitor: Visitor,
    table: ResolvedFeatureTable,
    values: Record<string, unknown>,
  ): Promise<TrialAnswer> {
    const missing = Object.entries(table.columns).filter(
      ([key, column]) =>
        column.kind === "image" &&
        !column.optional &&
        !(key in values) &&
        isCreateField(table, key, column),
    );
    const picture =
      missing.length > 0 && visitor instanceof SignedUp
        ? (await this.people.picture(visitor)).id
        : undefined;

    const answer = await visitor.send("POST", this.path(table), {
      ...values,
      ...(picture === undefined
        ? {}
        : Object.fromEntries(missing.map(([key]) => [key, picture]))),
    });
    if (CREATED.includes(answer.status) && visitor instanceof SignedUp) {
      const key = personColumnOf(table);
      const member =
        key === undefined ? visitor : this.subjects.get(Number(values[key]));
      if (member) this.place(table, values, member);
    }

    return answer;
  }

  /** Remembers who a new row is about, and what it belongs to. */
  private place(
    table: ResolvedFeatureTable,
    values: Readonly<Record<string, unknown>>,
    member: Member,
  ) {
    for (const place of [
      table.name,
      ...referencesOf(table).map(
        ({ key }) => `${table.name}:${String(values[key])}`,
      ),
    ]) {
      const members = this.placed.get(place) ?? new Set();
      this.placed.set(place, members.add(member));
    }
  }

  /**
   * Adds a row as somebody who may.
   *
   * @throws {TrialSkipped} When it is refused: by the table's own condition, or
   * as a problem that is reported already.
   */
  async add(
    table: ResolvedFeatureTable,
    { values, ...given }: GivenRow & { values?: Record<string, unknown> } = {},
  ): Promise<TrialRow> {
    const { owner } = given;
    const prepared = await this.prepare(table, given);
    const { parents } = prepared;
    const by = owner ?? (await this.author(table, parents));
    let row = { parents, values: values ?? prepared.values };
    let answer = await this.send(by, table, row.values);
    const isDistinct =
      table.unique.length > 0 ||
      Object.values(table.columns).some(({ unique }) => unique);
    const condition = table.create.if ?? table.check;
    const isPickyAboutDays =
      condition !== undefined &&
      Object.values(table.columns).some(
        ({ kind }) => kind === "date" || kind === "datetime",
      );
    const attempts = isPickyAboutDays
      ? MAX_DAYS
      : isDistinct || condition !== undefined
        ? MAX_ATTEMPTS
        : 1;
    // Rows of the site may have a made-up value already, such as a day.
    for (
      let attempt = 1;
      answer.status === 409 && attempt < attempts;
      attempt += 1
    ) {
      // "An address, if we post it": from now on with everything optional.
      row = await this.prepare(table, {
        ...given,
        filled: condition ? optionalTexts(table) : given.filled,
        owner: by,
        // With those asked for first, such as the product of an order.
        parents: [...new Set([...(given.parents ?? []), ...parents])],
      });
      answer = await this.send(by, table, row.values);
    }
    const hasWhere = referencesOf(table).some(({ column }) => column.where);
    if (answer.status === 409 && (condition || isDistinct || hasWhere)) {
      throw new TrialSkipped(
        `adding to ${table.name} answers ${quoted(answer)} for made-up values`,
      );
    }
    const who = isStaffOnly(table.create) ? "staff" : "a member";
    if (!this.findings.expect(answer, CREATED, who)) {
      throw new TrialSkipped(`nothing can be added to ${table.name}`);
    }

    const id = Number(Reflect.get(answer.body as object, "id"));
    // Who starts a group is in it, and not somebody from another group.
    const joined = this.feature.tables.get(table.authorJoins ?? "");
    for (const { column, key } of joined ? referencesOf(joined) : []) {
      if (joined && column.table === table.name) {
        this.place(joined, { [key]: id }, by);
      }
    }

    return { ...row, id, owner: by, table };
  }

  /**
   * The row as the page's list shows it, or `undefined` when it does not.
   *
   * @throws {TrialSkipped} When the list can't be read, which is reported.
   */
  async find(
    visitor: Visitor,
    { id, table }: TrialRow,
  ): Promise<StoredRow | undefined> {
    const answer = await visitor.send(
      "GET",
      this.path(table, `?id=${String(id)}`),
    );
    const who = visitor === this.people.guest() ? "a guest" : "a member";
    if (!this.findings.expect(answer, [200], who)) {
      throw new TrialSkipped(`the list of ${table.name} can't be read`);
    }

    return (answer.body as { rows?: StoredRow[] }).rows?.[0];
  }

  /** Whether a row has the values one part of `read` asks for. */
  private async hasShownValues(
    row: TrialRow,
    { where }: Pick<ResolvedReader, "where">,
  ): Promise<boolean> {
    if (Object.keys(where).length === 0) return true;
    const stored = await this.find(row.owner, row);

    return Object.entries(where).every(([key, value]) => {
      const current = stored?.[key] ?? null;
      if (typeof value === "object" && value !== null) {
        return Object.entries(value).every(
          ([name, wanted]) =>
            (current as null | Record<string, unknown>)?.[name] === wanted,
        );
      }

      return (
        (typeof current === "object" && current !== null && "id" in current
          ? current.id
          : current) === value
      );
    });
  }

  /** Whether the declaration shows the row to somebody who has no part in it. */
  async isOpenTo(viewer: "guest" | "member", row: TrialRow): Promise<boolean> {
    const { read } = row.table;
    let isShown = false;
    for (const reader of [read, ...read.others]) {
      if (
        reader.by !== "everyone" &&
        !(reader.by === "member" && viewer === "member")
      ) {
        continue;
      }
      isShown ||= await this.hasShownValues(row, reader);
    }
    if (!isShown) return false;
    for (const parent of row.parents) {
      if (parent.table === row.table) continue;
      if (!(await this.isOpenTo(viewer, parent))) return false;
    }

    return true;
  }

  /** Whether the site's search shows the row to a guest. */
  private async isFound({ id, table }: TrialRow): Promise<boolean | undefined> {
    await this.people.settle();
    const query = new URLSearchParams({
      sort: "newest",
      types: featureItemType(this.feature.name, table.name),
    });
    const { body, status } = await this.people
      .guest()
      .send("GET", `${CORE}/search?${query.toString()}`);
    if (status !== 200) return undefined;
    const { edges = [] } = body as { edges?: { itemId: unknown }[] };

    return edges.some(({ itemId }) => String(itemId) === String(id));
  }

  /** Who sees a row: a guest, another member and those it is for. */
  async tryRead(row: TrialRow, other: Member): Promise<string[]> {
    const { findings } = this;
    const { name } = row.table;
    if (!(await this.find(row.owner, row))) {
      findings.problem(
        `GET /api/${this.path(row.table)} does not show a row of ${name} to its author`,
      );
    }
    const open: string[] = [];
    for (const [viewer, visitor] of [
      ["guest", this.people.guest()],
      ["member", other],
    ] as const) {
      const expected = await this.isOpenTo(viewer, row);
      const visible = (await this.find(visitor, row)) !== undefined;
      if (visible !== expected) {
        findings.problem(
          `GET /api/${this.path(row.table)} ${visible ? "shows" : "hides"} a row of ${name} ${visible ? "to" : "from"} ${viewer === "guest" ? "a guest" : "another member"}, and \`read\` says ${expected ? "they see it" : "they don't"}`,
        );
      }
      if (visible) open.push(viewer);
    }
    const isFound = await this.isFound(row);
    if (open.includes("guest")) return isFound ? ["found by the search"] : [];
    if (isFound) {
      findings.problem(
        `GET /api/${CORE}/search shows a guest a row of ${name}, and \`read\` says they don't see it`,
      );
    }

    return [
      `${open.length > 0 ? "hidden from guests" : "hidden from other members"}${isFound === false ? " and the search" : ""}`,
      ...(open.includes("member") ? [] : await this.tryReaders(row)),
    ];
  }

  /** What others don't see has to be there for the people `read` names. */
  private async tryReaders(row: TrialRow): Promise<string[]> {
    const { read } = row.table;
    const passed: string[] = [];
    for (const reader of [read, ...read.others]) {
      if (!(await this.hasShownValues(row, reader))) continue;
      for (const person of reader.people) {
        const member = await this.insider(person, row.table, {
          parents: row.parents,
          self: row,
        });
        if (!member || member === row.owner) continue;
        // What it refers to has rules of its own, which may leave them out.
        const isVisible = (await this.find(member, row)) !== undefined;
        const parents = await Promise.all(
          row.parents.map(async parent => this.find(member, parent)),
        );
        if (isVisible) passed.push(`shown to ${nameOf(person)}`);
        else if (parents.every(parent => parent !== undefined)) {
          this.findings.problem(
            `GET /api/${this.path(row.table)} hides a row of ${row.table.name} from ${nameOf(person)}, and \`read\` says they see it`,
          );
        }
      }
    }

    return passed;
  }

  /** The limits on adding rows: once per member, a maximum, unique values. */
  private async tryLimits(table: ResolvedFeatureTable): Promise<string[]> {
    const passed: string[] = [];
    for (const { column, key, table: target } of referencesOf(table)) {
      if (target === table.name || column.optional) continue;
      if (column.oncePerUser) {
        const row = await this.add(table);
        const again = await this.send(row.owner, table, row.values);
        if (
          this.findings.expect(again, CONFLICT, "the same member again") &&
          column.oncePerUser === true
        ) {
          passed.push("once per member");
        }
      }
      if (column.maxRows !== undefined) {
        passed.push(...(await this.tryMaximum(table, key)));
      }
    }

    const distinct = table.unique.filter(key => key !== "user");
    const single = Object.entries(table.columns).filter(
      ([, column]) => column.unique,
    );
    if (table.unique.length > 0 || single.length > 0) {
      const row = await this.add(table);
      const other = await this.outsider([row]);
      const by =
        table.unique.includes("user") ||
        table.create.by !== "member" ||
        referencesOf(table).some(({ column }) => column.own)
          ? row.owner
          : other;
      const again = await this.send(by, table, row.values);
      if (this.findings.expect(again, CONFLICT, "somebody adding the same")) {
        const names = (
          table.unique.length > 0 ? distinct : single.map(([key]) => key)
        ).map(key => columnLabel(key, table.columns[key]).toLowerCase());
        passed.push(
          `same ${listed(names)}${table.unique.includes("user") ? " by one member" : ""} refused`,
        );
      }
    }

    return passed;
  }

  private async tryMaximum(
    table: ResolvedFeatureTable,
    key: string,
  ): Promise<string[]> {
    const { column } =
      referencesOf(table).find(entry => entry.key === key) ?? {};
    const { parents } = await this.prepare(table);
    const parent = parents.find(row => row.table.name === column?.table);
    if (!column || !parent) return [];
    const stored = await this.find(parent.owner, parent);
    const list = stored?.[table.name] as
      | { count: number; max: null | number; taken: number }
      | undefined;
    const max =
      typeof column.maxRows === "string"
        ? Number(stored?.[column.maxRows])
        : Number(column.maxRows);
    const taken = list?.taken ?? 0;
    const { count } = column;
    if (count !== undefined) {
      // One booking for more people than there are places.
      const { columns } = table;
      const { values } = await this.prepare(table, { parents });
      const wanted = max - taken + 1;
      if (wanted > (columns[count].max ?? wanted)) return [];
      const answer = await this.send(await this.author(table, parents), table, {
        ...values,
        [count]: wanted,
      });

      return this.findings.expect(
        answer,
        CONFLICT,
        `${String(wanted)} with ${String(max - taken)} of ${String(max)} left`,
      )
        ? [`${String(wanted)} for ${String(max - taken)} places refused`]
        : [];
    }
    if (max - taken > MAX_ROWS_TO_FILL) {
      return [`a maximum of ${String(max)} is too many to fill`];
    }

    const needed = max - taken + 1;
    const members =
      table.create.by === "member"
        ? (await this.people.take(needed + 1)).filter(
            member => member !== parent.owner,
          )
        : [];
    let last: TrialAnswer | undefined;
    for (let round = 1; round <= needed; round += 1) {
      const by = members[round - 1] ?? (await this.author(table, parents));
      const { values } = await this.prepare(table, { owner: by, parents });
      last = await this.send(by, table, values);
      if (round === needed) break;
      if (last.status === 409 && (table.create.if ?? table.check)) {
        throw new TrialSkipped(
          `adding to ${table.name} answers ${quoted(last)} for made-up values`,
        );
      }
      if (!this.findings.expect(last, CREATED, "a member")) return [];
    }

    return last &&
      this.findings.expect(
        last,
        CONFLICT,
        `number ${String(max + 1)} of at most ${String(max)}`,
      )
      ? [`${ordinal(max + 1)} refused (max ${String(max)})`]
      : [];
  }

  /** Who the rule lets in besides staff, among the people around a row. */
  private async allowed(
    { by, people = [] }: Pick<ResolvedRule, "by" | "people">,
    row: TrialRow,
    other: Member,
  ): Promise<{ label: string; member: Member }[]> {
    // Staff wrote the row themselves where only they may.
    const isStaffRow = isStaffOnly(row.table.create);
    const named: { label: string; member: Member }[] = [];
    for (const person of by === "member" ? [] : people) {
      const member = await this.insider(person, row.table, {
        parents: row.parents,
        self: row,
      });
      if (member) named.push({ label: nameOf(person), member });
    }

    return [...this.actor(by, row, other, isStaffRow), ...named];
  }

  private actor(
    by: FeatureActor,
    row: TrialRow,
    other: Member,
    isStaffRow: boolean,
  ): { label: string; member: Member }[] {
    switch (by) {
      case "member":
        return [{ label: "any member", member: other }];
      case "owner":
        return isStaffRow ? [] : [{ label: "author", member: row.owner }];
      case "parentOwner":
        return isStaffRow
          ? []
          : [
              {
                label: `author of ${row.parents.map(parent => parent.table.name).join(", ")}`,
                member: row.parents[0]?.owner ?? row.owner,
              },
            ];
      case "staff":
        return [];
    }
  }

  /**
   * One change of a row: a guest and somebody the rule leaves out are refused,
   * then everybody it names succeeds, each with a row of their own.
   */
  private async tryChange(
    name: string,
    rule: Pick<ResolvedRule, "by" | "if" | "people">,
    row: TrialRow,
    send: (visitor: Visitor, row: TrialRow) => Promise<TrialAnswer>,
  ): Promise<{ by: string; done: boolean; name: string; why?: string }> {
    const other = await this.outsider([row, ...row.parents]);
    let isGuarded = this.refused(
      await send(this.people.guest(), row),
      GUEST_REFUSED,
      "a guest",
    );
    if (isGuarded && rule.by !== "member") {
      isGuarded = this.refused(
        await send(other, row),
        REFUSED,
        "another member",
      );
    }
    if (isGuarded && isStaffOnly(rule) && !isStaffOnly(row.table.create)) {
      isGuarded = this.refused(
        await send(row.owner, row),
        REFUSED,
        "its author",
      );
    }

    const allowed = await this.allowed(rule, row, other);
    const by = allowed[0]?.label ?? "staff";
    // The row has changed already, so the last step would say nothing.
    if (!isGuarded) return { by, done: false, name };
    const restricted =
      name === "remove" &&
      childrenOf(this.feature, row.table.name).some(
        ({ column, table }) =>
          column.onDelete === "restrict" &&
          table.name === row.table.authorJoins,
      );
    const labels: string[] = [];
    for (const { label, member } of allowed.length > 0
      ? allowed
      : [{ label: "staff", member: await this.staff() }]) {
      let own = row;
      let by = member;
      if (labels.length > 0) {
        own = await this.add(row.table);
        const again = (await this.allowed(rule, own, other)).find(
          entry => entry.label === label,
        );
        if (!again) continue;
        by = again.member;
      }
      const answer = await send(by, own);
      if (answer.status === 409 && rule.if) {
        if (labels.length > 0) continue;

        return { by: label, done: false, name, why: quoted(answer) };
      }
      if (!this.findings.expect(answer, restricted ? CONFLICT : DONE, label)) {
        return { by: label, done: false, name };
      }
      labels.push(label);
    }

    return { by: labels.join(" and "), done: true, name };
  }

  private async tryChanges(
    table: ResolvedFeatureTable,
    first: TrialRow,
  ): Promise<string[]> {
    const results: Awaited<ReturnType<FeatureTrial["tryChange"]>>[] = [];
    const isDay = ({ kind }: ColumnSpec) =>
      Number(kind === "date" || kind === "datetime");
    const editable = Object.entries(table.columns)
      .filter(
        ([key, column]) =>
          column.kind !== "ref" &&
          column.kind !== "member" &&
          !isFixed(column) &&
          key !== table.noOverlap?.from &&
          key !== table.noOverlap?.to &&
          !column.unique &&
          // Only some times are free, see `trySlots`.
          !column.slot &&
          !table.unique.includes(key) &&
          (table.update.fields
            ? table.update.fields.includes(key)
            : isCreateField(table, key, column)),
      )
      // A condition refuses days sooner than anything else.
      .sort(([, a], [, b]) => isDay(a) - isDay(b));
    const stored = await this.find(first.owner, first);
    const edit = editable
      .map(([key, column]) => ({
        key,
        value: otherValue(column, stored?.[key], this.timeZone),
      }))
      .find(({ value }) => value !== undefined);
    if (edit) {
      results.push(
        await this.tryChange(
          table.update.fields
            ? `change ${listed(table.update.fields)}`
            : "edit",
          { ...table.update, if: table.update.if ?? table.check },
          first,
          async (visitor, { id }) =>
            visitor.send("PATCH", this.path(table, `/${String(id)}`), {
              [edit.key]: edit.value,
            }),
        ),
      );
    }
    /** The actions that lead to each one that worked, itself included. */
    const ways: string[][] = [];
    const notes: string[] = [];
    type Change = Awaited<ReturnType<FeatureTrial["tryChange"]>>;
    const tryAction = async (action: string): Promise<Change> => {
      const rule = table.actions[action];
      const run = async (
        visitor: Visitor,
        { id }: TrialRow,
        name: string = action,
      ) => visitor.send("POST", this.path(table, `/${String(id)}/${name}`));
      let way: string[] = [];
      let result = await this.tryChange(
        action,
        rule,
        await this.add(table),
        run,
      );
      // It may depend on what other ones change: "ready" on "confirm".
      for (const earlier of [
        ...ways.toReversed().slice(0, MAX_WAYS),
        // Or on several of them: "ship" on "pay" and "pack".
        ways.flatMap(names => names.slice(-1)),
      ]) {
        if (result.why === undefined) break;
        const row = await this.add(table);
        const staff = await this.staff();
        for (const name of earlier) await run(staff, row, name);
        const again = await this.tryChange(action, rule, row, run);
        if (again.why !== undefined) continue;
        result = again;
        way = earlier;
      }
      if (!result.done) return result;
      ways.push([...way, action]);
      const effects = await this.orWhy(async () => [
        await tryClears(this, table, action, way),
        await tryEffects(this, table, action, way),
      ]);
      const tried = effects.filter(text => !text.startsWith(NOT_TRIED));
      notes.push(...effects.filter(text => !tried.includes(text)));
      const then = tried.filter(text => text !== "").join(", ");

      return then === ""
        ? result
        : { ...result, name: `${action} (then ${then})` };
    };
    const tried = new Map<string, Change>();
    for (const action of Object.keys(table.actions)) {
      tried.set(action, await tryAction(action));
    }
    for (const [action, { why }] of tried) {
      // One declared after it may lead there.
      if (why !== undefined && ways.length > 0) {
        tried.set(action, await tryAction(action));
      }
    }
    results.push(...tried.values());
    const passedSteps = [...tried].filter(
      ([action, { done }]) =>
        done && table.steps.some(({ actions }) => actions.includes(action)),
    ).length;
    const isInOrder = passedSteps > 1 && (await this.tryStepOrder(table));
    const closed = await this.tryAfterFirstStep(table);
    results.push(
      await this.tryChange(
        "remove",
        table.remove,
        await this.add(table),
        async (visitor, { id }) =>
          visitor.send("DELETE", this.path(table, `/${String(id)}`)),
      ),
    );

    return [
      ...[
        ...Map.groupBy(
          results.filter(({ done }) => done),
          ({ by }) => by,
        ),
      ].map(([by, done]) => `${by}: ${listed(done.map(({ name }) => name))}`),
      ...(isInOrder ? ["no step skipped"] : []),
      ...closed,
      ...results.flatMap(({ name, why }) =>
        why === undefined ? [] : [`${NOT_TRIED}${name}, which answers ${why}`],
      ),
      ...notes,
    ];
  }

  /** Whether the last step is refused to a row still in its first. */
  private async tryStepOrder(table: ResolvedFeatureTable): Promise<boolean> {
    const last = table.steps
      .find(({ actions }) => actions.length > 1)
      ?.actions.at(-1);
    if (last === undefined) return false;
    const row = await this.add(table);

    return this.findings.expect(
      await (
        await this.staff()
      ).send("POST", this.path(table, `/${String(row.id)}/${last}`)),
      CONFLICT,
      "staff skipping a step",
    );
  }

  /** What the author can't do any more once staff have taken over. */
  private async tryAfterFirstStep(
    table: ResolvedFeatureTable,
  ): Promise<string[]> {
    const [step] = table.steps;
    if (!step || isStaffOnly(table.create)) return [];
    const [first] = step.actions;
    const row = await this.add(table);
    const path = this.path(table, `/${String(row.id)}`);
    const moved = await (await this.staff()).send("POST", `${path}/${first}`);
    if (!DONE.includes(moved.status)) return [];

    const closed: string[] = [];
    if (
      step.cancel !== undefined &&
      table.actions[step.cancel].by !== "staff"
    ) {
      const answer = await row.owner.send("POST", `${path}/${step.cancel}`);
      if (this.findings.expect(answer, CONFLICT, `its author after ${first}`)) {
        closed.push(step.cancel);
      }
    }
    if (step.locked.includes("remove")) {
      const answer = await row.owner.send("DELETE", path);
      if (this.findings.expect(answer, CONFLICT, `its author after ${first}`)) {
        closed.push("remove");
      }
    }

    return closed.length > 0
      ? [`author after ${first}: no ${closed.join(" or ")}`]
      : [];
  }

  /** A day a date column closes, which nobody can pick. */
  private async tryClosed(table: ResolvedFeatureTable): Promise<string[]> {
    const passed: string[] = [];
    const today = todayIn(this.timeZone);
    for (const [key, column] of Object.entries(table.columns)) {
      if (!column.closed?.length || !isCreateField(table, key, column)) {
        continue;
      }
      const { first, last } = dayLimits(column, today);
      const day = Array.from({ length: MAX_DAYS_AHEAD }, (_, ahead) =>
        addDays(first ?? today, ahead),
      ).find(
        candidate =>
          isClosed(column, candidate) && (last === null || candidate <= last),
      );
      if (day === undefined) continue;
      const { parents, values } = await this.prepare(table);
      const answer = await this.send(await this.author(table, parents), table, {
        ...values,
        [key]: day,
      });
      if (this.findings.expect(answer, WRONG_VALUE, `${key} on a closed day`)) {
        passed.push(`${key} on ${column.closed.join(", ")} refused`);
      }
    }

    return passed;
  }

  /** What a condition answers for each of the next days, such as a day off. */
  private async tryDays(table: ResolvedFeatureTable): Promise<string[]> {
    const day = Object.entries(table.columns).find(
      ([key, column]) =>
        column.kind === "date" && isCreateField(table, key, column),
    );
    // Only the condition may refuse: no other limit that a second row meets.
    const isLimited =
      table.noOverlap !== undefined ||
      table.unique.length > 0 ||
      Object.values(table.columns).some(
        ({ maxRows, oncePerUser, unique }) =>
          maxRows !== undefined || Boolean(oncePerUser) || unique === true,
      );
    const { by } = table.create;
    const condition = table.create.if ?? table.check;
    if (!day || !condition || isLimited || by === "parentOwner") return [];
    const [key, column] = day;
    const refused = new Map<string, string[]>();
    // Values the condition takes, so that only the day decides.
    const { parents, values } = await this.add(table);
    let accepted: undefined | { id: number; owner: Member };
    let refusedDay: string | undefined;
    let tried = 0;
    const start = Math.max(1, daysAhead(column.from ?? 0));
    for (let ahead = start; ahead < start + MAX_DAYS; ahead += 1) {
      const date = addDays(todayIn(this.timeZone), ahead);
      const [member] =
        by === "member"
          ? await this.people.take(1)
          : [await this.author(table, parents)];
      const answer = await this.send(member, table, { ...values, [key]: date });
      if (answer.status !== 400) tried += 1;
      if (CREATED.includes(answer.status)) {
        accepted ??= {
          id: Number(Reflect.get(answer.body as object, "id")),
          owner: member,
        };
      }
      if (answer.status !== 409) continue;
      refusedDay ??= date;
      const weekday = new Date(date).toLocaleDateString("en", {
        timeZone: "UTC",
        weekday: "short",
      });
      const why = quoted(answer);
      refused.set(why, [...(refused.get(why) ?? []), `${weekday} ${date}`]);
    }

    const isHeldWhenEdited =
      accepted !== undefined &&
      refusedDay !== undefined &&
      table.check !== undefined &&
      table.update.by !== "staff" &&
      (table.update.fields?.includes(key) ?? true) &&
      this.findings.expect(
        await accepted.owner.send(
          "PATCH",
          this.path(table, `/${String(accepted.id)}`),
          { [key]: refusedDay },
        ),
        CONFLICT,
        "its author moving it to a refused day",
      );

    return [...refused].map(
      ([why, dates]) =>
        `${key} ${dates.length === tried ? "on each of the next days" : listed(dates)} answers ${why}${isHeldWhenEdited ? ", also when edited" : ""}`,
    );
  }

  /** Parents in every other state their own form or actions can give them. */
  private async otherStates(
    table: ResolvedFeatureTable,
    wanted: Readonly<Record<string, unknown>> = {},
  ): Promise<{ isLeftOut: boolean; parent: TrialRow; state: string }[]> {
    const states: Awaited<ReturnType<FeatureTrial["otherStates"]>> = [];
    for (const [key, column] of Object.entries(table.columns)) {
      const isAsked = isCreateField(table, key, column);
      // Staff may edit it, or only its buttons change it.
      const isEditable =
        table.update.fields?.includes(key) ?? column.steps === undefined;
      if (!isAsked && !isEditable) continue;
      const pastValue =
        isAsked && !column.from ? PAST[column.kind]?.() : undefined;
      // A condition of its own may refuse the values, which says nothing here.
      if (
        isAsked &&
        pastValue === undefined &&
        (table.create.if ?? table.check)
      ) {
        continue;
      }
      const { parents, values } = await this.prepare(table, { wanted });
      const current = values[key] ?? column.default;
      const others =
        column.kind === "flag"
          ? [current !== true]
          : column.kind === "choice"
            ? (column.options ?? []).filter(option => option !== current)
            : pastValue === undefined
              ? []
              : [pastValue];
      for (const value of others.slice(0, MAX_STATES)) {
        const fresh = await this.prepare(table, { parents, wanted });
        const parent = await this.add(table, {
          parents,
          values: isAsked ? { ...fresh.values, [key]: value } : fresh.values,
        });
        if (!isAsked) {
          const { status } = await (
            await this.staff()
          ).send("PATCH", this.path(table, `/${String(parent.id)}`), {
            [key]: value,
          });
          if (!DONE.includes(status)) continue;
        }
        states.push({
          isLeftOut: key in wanted,
          parent,
          state: `with ${columnLabel(key, column).toLowerCase()} ${typeof value === "boolean" ? (value ? "on" : "off") : PAST[column.kind] ? "in the past" : `"${value}"`}`,
        });
      }
    }
    const before: string[] = [];
    for (const action of Object.keys(table.actions)) {
      const staff = await this.staff();
      const run = async (parent: TrialRow, name: string) =>
        DONE.includes(
          (
            await staff.send(
              "POST",
              this.path(table, `/${String(parent.id)}/${name}`),
            )
          ).status,
        );
      let parent = await this.add(table);
      let isDone = await run(parent, action);
      // A later step needs the ones before it.
      if (!isDone && before.length > 0) {
        parent = await this.add(table);
        for (const earlier of before) await run(parent, earlier);
        isDone = await run(parent, action);
      }
      if (!isDone) continue;
      before.push(action);
      states.push({ isLeftOut: false, parent, state: `after ${action}` });
    }

    return states;
  }

  /** What a condition answers when the row it refers to is in another state. */
  private async tryParentStates(row: TrialRow): Promise<string[]> {
    const { table } = row;
    const references = referencesOf(table).filter(
      ({ key, column }) =>
        isCreateField(table, key, column) &&
        !column.optional &&
        column.by === undefined,
    );
    if (table.create.by === "parentOwner") return [];
    const tried =
      (table.create.if ?? table.check)
        ? references.slice(0, MAX_PARENTS)
        : references.filter(({ column }) => column.where);
    const refused: string[] = [];
    for (const reference of tried) {
      const parentTable = this.feature.tables.get(reference.table);
      if (
        !parentTable ||
        parentTable === table ||
        (table.unique.length > 0 && !table.unique.includes(reference.key))
      ) {
        continue;
      }
      refused.push(
        ...(await this.tryStatesOf(row, { ...reference, parentTable })),
      );
    }

    return refused;
  }

  private async tryStatesOf(
    row: TrialRow,
    {
      column,
      key,
      parentTable,
    }: ReturnType<typeof referencesOf>[number] & {
      parentTable: ResolvedFeatureTable;
    },
  ): Promise<string[]> {
    const { table } = row;
    const refused: string[] = [];
    for (const { isLeftOut, parent, state } of await this.otherStates(
      parentTable,
      column.where,
    )) {
      const fresh = await this.prepare(table, { parents: [parent] });
      const renewed = Object.entries(fresh.values).filter(
        ([name]) =>
          table.columns[name].unique === true ||
          table.columns[name].kind === "ref",
      );
      const answer = await this.send(
        await this.author(table, fresh.parents),
        table,
        {
          ...row.values,
          ...Object.fromEntries(renewed),
          [key]: parent.id,
        },
      );
      // No condition of its own says so, the declaration does.
      if (isLeftOut) {
        this.findings.expect(
          answer,
          [404, 409],
          `a member choosing ${parentTable.name} ${state}`,
        );
      }
      // 404 when `read` hides the parent in that state.
      if (answer.status === 409 || answer.status === 404) {
        refused.push(`${parentTable.name} ${state} answers ${quoted(answer)}`);
      }
    }

    return refused;
  }

  /**
   * What a condition answers to the author of the row it refers to: "You can't
   * rate your own recipe." Others have added one already.
   */
  private async tryOwnParent(table: ResolvedFeatureTable): Promise<string[]> {
    if (table.create.by !== "member") return [];
    const answers: string[] = [];
    for (const { column, key, table: target } of referencesOf(table)) {
      const parentTable = this.feature.tables.get(target);
      if (
        column.own === true ||
        column.by !== undefined ||
        (column.own === undefined && !(table.create.if ?? table.check)) ||
        parentTable === undefined ||
        parentTable === table ||
        parentTable.create.by !== "member" ||
        parentTable.authorJoins !== undefined ||
        !isCreateField(table, key, column)
      ) {
        continue;
      }
      const { parents, values } = await this.prepare(table, { filled: [key] });
      const parent = parents.find(row => row.table === parentTable);
      if (!parent) continue;
      const answer = await this.send(parent.owner, table, values);
      if (column.own === false) {
        const label = columnLabel(key, column).toLowerCase();
        if (
          this.findings.expect(
            answer,
            CONFLICT,
            `a member with their own ${key}`,
          )
        ) {
          answers.push(`their own ${label} refused`);
        }
        continue;
      }
      if (answer.status === 409) {
        answers.push(
          `their own ${columnLabel(key, column).toLowerCase()} answers ${quoted(answer)}`,
        );
      }
    }

    return answers;
  }

  private async tryTable(table: ResolvedFeatureTable): Promise<string[]> {
    const { findings } = this;
    let { parents, values } = await this.prepare(table);
    let added = "add";
    if (table.guests) {
      added = await this.tryGuests(table, { parents, values });
      ({ parents, values } = await this.prepare(table));
    } else {
      this.refused(
        await this.send(this.people.guest(), table, values),
        GUEST_REFUSED,
        "a guest",
      );
    }
    const { by } = table.create;
    if (by !== "member") {
      this.refused(
        await this.send(await this.outsider(parents), table, values),
        REFUSED,
        "a member who may not add",
      );
    }

    const row = await this.add(table, { parents, values });
    const passed = [
      by === "member"
        ? added
        : by === "staff"
          ? isStaffOnly(table.create)
            ? "only staff add"
            : `only ${listed((table.create.people ?? []).map(nameOf))} add`
          : `only the author of ${parents.map(parent => parent.table.name).join(", ")} adds`,
    ];
    if (table.authorJoins !== undefined) {
      const joined = (await this.find(row.owner, row))?.[table.authorJoins] as
        | undefined
        | { count: number; mine: null | number };
      const place = this.feature.tables.get(table.authorJoins);
      if (joined?.count === 1) {
        // Without a way to delete what they started, they may leave it.
        const stays =
          place?.remove.keepsAuthor === true &&
          joined.mine !== null &&
          this.refused(
            await row.owner.send(
              "DELETE",
              this.path(place, `/${String(joined.mine)}`),
            ),
            [...REFUSED, ...CONFLICT],
            "its author, who stays in it",
          );
        passed.push(
          `its author is in ${table.authorJoins}${stays ? " and can't leave it" : ""}`,
        );
      } else {
        findings.problem(
          `POST /api/${this.path(table)}: authorJoins puts the author in ${table.authorJoins}, which has ${String(joined?.count ?? 0)} rows`,
        );
      }
    }
    const other = await this.outsider([row, ...row.parents]);
    passed.push(
      ...(await this.tryRead(row, other)),
      ...(await this.orWhy(async () => tryFilters(this, row))),
      ...(await this.orWhy(async () => tryReadElsewhere(this, table))),
      ...(await this.orWhy(async () => tryBelonging(this, table))),
      ...(await this.orWhy(async () => tryElsewhere(this, row))),
      ...(await this.orWhy(async () => tryLeaving(this, table))),
      ...(await this.tryLimits(table)),
      ...(await this.tryClosed(table)),
      ...(await this.tryDays(table)),
      ...(await this.tryParentStates(row)),
      ...(await this.orWhy(async () => this.tryOwnParent(table))),
      ...(await this.orWhy(async () => tryPictures(this, table))),
      ...(await this.orWhy(async () => tryRatings(this, table))),
      ...(await this.orWhy(async () => tryOwn(this, table))),
      ...(await this.orWhy(async () => tryComputed(this, table))),
      ...(await this.orWhy(async () => tryCodes(this, table))),
      ...(await this.orWhy(async () => tryCart(this, table))),
      ...(await this.orWhy(async () => tryNeeds(this, table))),
      ...(await this.orWhy(async () => tryOverlap(this, table))),
      ...(await this.orWhy(async () => trySlots(this, table))),
      ...(await this.orWhy(async () => tryOncePerGroup(this, table))),
      ...(await this.tryChanges(table, row)),
      ...(await this.orWhy(async () => tryPages(this, table))),
    );

    return passed;
  }

  /** What a part says, or why it can't be tried, which ends that part only. */
  async orWhy(run: () => Promise<string[]>): Promise<string[]> {
    try {
      return await run();
    } catch (error) {
      if (!(error instanceof TrialSkipped)) throw error;

      return [`${NOT_TRIED}${error.message}`];
    }
  }

  /** A guest sends the form, and can't read what they sent. */
  private async tryGuests(
    table: ResolvedFeatureTable,
    { parents, values }: Pick<TrialRow, "parents" | "values">,
  ): Promise<string> {
    const guest = this.people.guest();
    const answer = await this.send(guest, table, values);
    if (!this.findings.expect(answer, CREATED, "a guest")) {
      throw new TrialSkipped(`guests can't add to ${table.name}`);
    }
    const staff = await this.staff();
    const row: TrialRow = {
      id: Number(Reflect.get(answer.body as object, "id")),
      owner: staff,
      parents,
      table,
      values,
    };
    const path = `GET /api/${this.path(table)}`;
    if (await this.find(guest, row)) {
      this.findings.problem(
        `${path} shows a guest what a guest added to ${table.name}`,
      );
    }
    if (!(await this.find(staff, row))) {
      this.findings.problem(
        `${path} hides what a guest added to ${table.name} from staff`,
      );
    }

    return "add, guests too";
  }

  async run(): Promise<string[]> {
    const before = this.findings.problems.length;
    const tables = inOrder(this.feature.tables);
    const passed = new Map<ResolvedFeatureTable, string[]>();
    const skipped: string[] = [];
    for (const table of tables) {
      try {
        passed.set(table, await this.tryTable(table));
      } catch (error) {
        if (!(error instanceof TrialSkipped)) throw error;
        skipped.push(error.message);
      }
    }
    // These need the rows of the tables that refer to theirs.
    for (const [table, parts] of passed) {
      parts.push(
        ...(await this.orWhy(async () => tryWinner(this, table))),
        ...(await this.orWhy(async () => trySorts(this, table))),
      );
    }
    for (const [table, parts] of passed) {
      const told = await this.people.notified(
        notificationSubject(this.feature.name, table.name),
      );
      if (told.has(ADDED_NOTIFICATION)) {
        parts.push(
          answererOf(table) === "staff"
            ? "staff notified of new ones"
            : `new ones notify the author of ${listed(referencesOf(table).map(({ table: parent }) => parent))}`,
        );
      }
      if (told.has(STATUS_NOTIFICATION))
        parts.push("author notified of changes");
    }
    const phrases = [...passed].map(([{ name }, parts]) => {
      const text = [...new Set(parts)].join(", ");

      return tables.length === 1 ? text : `${name}: ${text}`;
    });

    return [
      ...phrases,
      ...(phrases.length > 0 &&
      this.refusals > 0 &&
      this.findings.problems.length === before
        ? ["Guests and everybody else refused"]
        : []),
      ...[...new Set(skipped)].map(reason => `${NOT_TRIED}${reason}`),
    ];
  }
}

/** Everybody who counts as staff on the feature's page, by role. */
const managersOf = (
  { name }: ResolvedFeature,
  roles: readonly ModeratorRole[],
): string =>
  `Staff are ${listed([
    "administrators",
    ...roles
      .filter(
        ({ permissions, unrestricted }) =>
          unrestricted ||
          permissions.some(
            ({ module, permission, plugin }) =>
              module === name &&
              permission === FEATURE_PERMISSION &&
              plugin === FEATURES_PLUGIN_ID,
          ),
      )
      .map(role => role.name),
  ])}`;

/** Tries every feature in the app's `src/features`, one line each. */
export const tryFeatures = async ({
  features,
  findings,
  people,
  roles,
  timeZone,
}: {
  features: readonly ResolvedFeature[];
  findings: TrialFindings;
  people: TrialPeople;
  /** The moderator roles of the site. */
  roles: readonly ModeratorRole[];
  timeZone: string;
}): Promise<TrialLine[]> => {
  const lines: TrialLine[] = [];
  for (const feature of features) {
    const line = await findings.part(`/${feature.name}`, async () => [
      ...(await new FeatureTrial({
        feature,
        findings,
        people,
        timeZone,
      }).run()),
      // Without moderators nobody wonders which of them may.
      ...(roles.length > 0 ? [managersOf(feature, roles)] : []),
    ]);
    if (line) lines.push(line);
  }

  return lines;
};
