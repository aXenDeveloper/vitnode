import type {
  FeatureTableView,
  FeatureView,
} from "@vitnode/api/features/client";
import type { CartLine, ColumnSpec } from "@vitnode/api/features/columns";
import type { PublicPerson } from "@vitnode/api/lib/public-people";

import { humanize } from "@vitnode/api/features/columns";
import { todayIn } from "@vitnode/api/features/schema";
import { isAtThatTime, isWhen } from "@vitnode/api/features/times";
import { useFormatter, useTranslations } from "use-intl";

import type { AppFeaturePage } from "@/tanstack/features";

import { UserFormat } from "@/components/user-format";
import { featureRowPath } from "@/routing/feature-routes";

import type { AnyRow } from "./types";

import { siteFeature } from "./admin-name";
import { CartLines } from "./cart-lines";
import { Picture } from "./picture";
import { Stars } from "./stars";

type Plain = boolean | null | number | string | undefined;

/** The value of a column; its row's own type is only known to the page. */
export const fieldOf = (row: AnyRow, key: string): Plain =>
  (row as unknown as Record<string, Plain>)[key];

/** The row a reference column points to. */
export const referredBy = (row: AnyRow, key: string): AnyRow | undefined =>
  (row as unknown as Record<string, AnyRow | undefined>)[key];

/** A member in a `member()` column; `null` once their account is gone. */
export const personIn = (row: AnyRow, key: string): null | PublicPerson =>
  (row as unknown as Record<string, null | PublicPerson | undefined>)[key] ??
  null;

/**
 * The column with the member a row is about, when that is all it says: a player
 * of a team, and not who cuts the hair.
 */
export const subjectColumnOf = ({
  columns,
  createFields,
}: FeatureTableView): string | undefined =>
  createFields.every(key =>
    ["choice", "member", "ref"].includes(columns[key].kind),
  ) &&
  createFields.filter(
    key => columns[key].kind === "ref" && !columns[key].optional,
  ).length < 2
    ? createFields.find(
        key => columns[key].kind === "member" && !columns[key].optional,
      )
    : undefined;

/** Who a row is about: the member it names, or else who added it. */
export const personOf = (
  table: FeatureTableView,
  row: AnyRow,
): null | PublicPerson => {
  const key = subjectColumnOf(table);

  return key === undefined ? row.user : personIn(row, key);
};

/** Whether `update` lets this viewer change a column, `undefined` when it says nothing. */
export const mayChange = (
  { update, updateFields }: FeatureTableView,
  key: string,
  staff: boolean,
): boolean | undefined =>
  // `fields` is for those the rule names, and staff are more than that.
  staff && update !== "staff" ? undefined : updateFields?.includes(key);

/** Whether somebody else says yes or no to the rows of a table. */
export const hasDecision = ({ columns }: FeatureTableView): boolean =>
  Object.values(columns).some(({ decision }) => decision !== undefined);

/** Whether a row is past what others wait for: an accepted member. */
export const isSettled = (table: FeatureTableView, row: AnyRow): boolean =>
  Object.entries(table.only).every(
    ([key, value]) => fieldOf(row, key) === value,
  );

const NAMES = new Set(["headline", "name", "question", "subject", "title"]);

/**
 * The column that names a row: a text called `title`, `name` or the like, or
 * else the first one-line text or reference. An order is then named after what
 * was ordered, and not after the phone number that follows.
 */
export const titleColumnOf = (table: FeatureTableView): string | undefined => {
  const columns = Object.entries(table.columns).filter(
    ([, { by, kind, multiline, optional }]) =>
      !optional &&
      by === undefined &&
      (kind === "ref" || (kind === "text" && !multiline)),
  );

  return (
    columns.find(([key, { kind }]) => kind === "text" && NAMES.has(key)) ??
    // An order is not called what its phone number is.
    (cartColumnOf(table) === undefined ? columns[0] : undefined)
  )?.[0];
};

/** Names of many that are also the name of one. */
const SAME = /(?:news|series|species)$/;

/** One row of a table, which is named after many: "comment", "match". */
export const oneOf = (table: string): string => {
  const name = humanize(table).toLowerCase();

  return SAME.test(name)
    ? name
    : name
        .replace(/ies$/, "y")
        .replace(/(ss|sh|ch|x)es$/, "$1")
        .replace(/([^s])s$/, "$1");
};

/** "3 comments", "1 comment". */
export const countLabel = (count: string, table: string): string =>
  `${count} ${count === "1" ? oneOf(table) : humanize(table).toLowerCase()}`;

/** What a row without a name is called in a list or a question. */
export const rowNumber = ({ id }: AnyRow): string => `#${String(id)}`;

export const titleOf = (
  view: FeatureView,
  table: string,
  row: AnyRow,
): string => {
  const subject = subjectColumnOf(view.tables[table]);
  if (subject !== undefined) {
    const person = personIn(row, subject);

    return person ? (person.fullName ?? person.name) : rowNumber(row);
  }
  const key = titleColumnOf(view.tables[table]);
  const column =
    key === undefined ? undefined : view.tables[table].columns[key];
  const parent = key !== undefined && referredBy(row, key);
  if (column?.table !== undefined && column.table !== table && parent) {
    return titleOf(view, column.table, parent);
  }
  const value = key !== undefined && fieldOf(row, key);

  return typeof value === "string" && value !== "" ? value : rowNumber(row);
};

const MAX_HEADING = 80;

/** What the page of a row is called: its title, or the start of what it says. */
export const headingOf = (
  view: FeatureView,
  table: string,
  row: AnyRow,
): string => {
  const title = titleOf(view, table, row);
  const { columns } = view.tables[table];
  const isPost = !isPrivateTable(view.tables[table]) && row.user !== null;
  if (title !== rowNumber(row) || !isPost) return title;
  const text = Object.keys(columns)
    .filter(key => columns[key].kind === "text")
    .map(key => String(fieldOf(row, key) ?? "").trim())
    .find(value => value !== "")
    ?.replaceAll(/\s+/g, " ");
  if (text === undefined) return title;

  return text.length <= MAX_HEADING
    ? text
    : `${text.slice(0, MAX_HEADING).replace(/\s+\S*$/, "")}…`;
};

/** A choice as a label: `"picked up"` reads "Picked up", `"PlayStation"` stays. */
export const choiceLabel = (value: string): string =>
  value === value.toLowerCase()
    ? `${value.charAt(0).toUpperCase()}${value.slice(1)}`
    : value;

/** A table nobody but staff, the author or the parent's author reads. */
export const isPrivateTable = (table: FeatureTableView): boolean =>
  table.read !== "everyone" && table.read !== "member";

/** Whether a row has what the `where` of a page asks for. */
export const isOnPage = (
  { tables, timeZone }: FeatureView,
  { table, where }: Pick<AppFeaturePage, "table" | "where">,
  row: AnyRow,
): boolean =>
  Object.entries(where).every(([key, value]) => {
    const column = tables[table].columns[key];
    const current = fieldOf(row, key);

    return isWhen(column, value)
      ? isAtThatTime(column, current, value, timeZone)
      : current === value;
  });

/** Whether adding a row takes one click: there is nothing to fill in but the parent. */
export const isOneClick = (
  table: FeatureTableView,
  parentKey: string,
): boolean => table.createFields.every(key => key === parentKey);

/** Whether rows can be added by choosing what they belong to in the form. */
export const startsFromForm = ({ columns }: FeatureTableView): boolean =>
  Object.values(columns).every(({ kind }) => kind !== "cart");

/** The column with what was ordered, if it has one. */
export const cartColumnOf = (table: FeatureTableView): string | undefined =>
  columnOfKind(table, "cart");

/** The column with the price of what a cart holds. */
export const priceColumnOf = (
  tables: Record<string, FeatureTableView>,
  { of = "", price }: ColumnSpec,
): ColumnSpec | undefined =>
  price === undefined ? undefined : tables[of].columns[price];

/** Whether the date after which a row can't be chosen has passed. */
export const hasPassed = (
  { tables, timeZone }: FeatureView,
  { of, table, until }: Pick<ColumnSpec, "of" | "table" | "until">,
  row: AnyRow,
): boolean => {
  const end = until === undefined ? null : fieldOf(row, until);
  if (typeof end !== "string") return false;

  return tables[table ?? of ?? ""].columns[until ?? ""].kind === "date"
    ? end < todayIn(timeZone)
    : Date.parse(end) < Date.now();
};

const columnOfKind = (
  { columns }: FeatureTableView,
  kind: ColumnSpec["kind"],
): string | undefined =>
  Object.keys(columns).find(key => columns[key].kind === kind);

/** The column with a row's picture, if it has one. */
/** Whether members add a photo to what they write, or leave it out. */
export const hasOwnPhotos = (table: FeatureTableView): boolean => {
  const image = imageColumnOf(table);

  return (
    image !== undefined &&
    table.create !== "staff" &&
    table.columns[image].optional === true
  );
};

export const imageColumnOf = (table: FeatureTableView): string | undefined =>
  columnOfKind(table, "image");

/** The column with the stars a row gives, if it has one. */
export const ratingColumnOf = (table: FeatureTableView): string | undefined =>
  columnOfKind(table, "rating");

/** The address of a row's own page, for a table with `rowPages`. */
export const rowHrefOf = (
  view: FeatureView,
  table: string,
  { id }: Pick<AnyRow, "id">,
): string | undefined =>
  view.tables[table].rowPages
    ? featureRowPath(
        {
          name: siteFeature(view.name),
          rowPages: Object.keys(view.tables).filter(
            name => view.tables[name].rowPages,
          ),
        },
        table,
        id,
      )
    : undefined;

/** The same rows with the winners of a contest in front. */
export const winnersFirst = <Row extends AnyRow>(
  rows: readonly Row[],
): readonly Row[] =>
  rows.some(({ isWinner }) => isWinner)
    ? [
        ...rows.filter(({ isWinner }) => isWinner),
        ...rows.filter(({ isWinner }) => !isWinner),
      ]
    : rows;

/** The tables of `view` whose rows refer to `table`. */
export const childTablesOf = (view: FeatureView, table: string): string[] =>
  Object.entries(view.tables).flatMap(([name, { columns }]) =>
    // Nobody types a code on the page of the code itself.
    Object.values(columns).some(
      column => column.table === table && column.by === undefined,
    )
      ? [name]
      : [],
  );

/** One value, written the way the visitor's language writes it. */
export const FeatureValue = ({
  column,
  row,
  table,
  view,
}: {
  column: string;
  row: AnyRow;
  table: FeatureTableView;
  view: FeatureView;
}) => {
  const format = useFormatter();
  const t = useTranslations("core.features");
  const spec = table.columns[column];
  const value = fieldOf(row, column);
  if (value === null || value === undefined || value === "") return null;

  switch (spec.kind) {
    case "cart":
      return (
        <CartLines
          hasTotal={
            spec.price !== undefined &&
            !Object.values(table.columns).some(({ computed }) => computed)
          }
          lines={value as unknown as readonly CartLine[]}
          price={priceColumnOf(view.tables, spec)}
        />
      );
    case "choice":
      return choiceLabel(String(value));
    case "text":
      return String(value);
    case "date":
      // A calendar day has no time zone: noon UTC reads as it in any.
      return (
        <time dateTime={String(value)}>
          {format.dateTime(new Date(`${String(value)}T12:00:00Z`), {
            dateStyle: "medium",
            timeZone: "UTC",
          })}
        </time>
      );
    case "datetime":
      return (
        <time dateTime={String(value)} suppressHydrationWarning>
          {format.dateTime(new Date(String(value)), {
            dateStyle: "medium",
            timeStyle: "short",
            // An appointment is where the site is, wherever it is read.
            ...(spec.slot ? { timeZone: view.timeZone } : {}),
          })}
        </time>
      );
    case "flag":
      return value === true ? t("yes") : t("no");
    case "image":
      return (
        <Picture
          alt={spec.label}
          className="max-w-sm rounded-lg"
          value={String(value)}
        />
      );
    case "int":
      // 12,345 but 2024: most whole numbers of four digits are years.
      return format.number(Number(value), { useGrouping: "min2" });
    case "member": {
      const person = personIn(row, column);

      return person && <UserFormat avatar link user={person} />;
    }
    case "number":
      return format.number(Number(value), {
        maximumFractionDigits: spec.decimals ?? 2,
        minimumFractionDigits: spec.decimals ?? 2,
        ...(spec.currency === undefined
          ? {}
          : { currency: spec.currency, style: "currency" }),
      });
    case "rating":
      return <Stars max={spec.max} value={Number(value)} />;
    case "ref":
      return titleOf(view, spec.table ?? "", referredBy(row, column) ?? row);
  }
};
