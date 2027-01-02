import type { Column } from "@vitnode/api/features/columns";
import type {
  FeatureRowValues,
  FeatureTables,
  TablesOf,
} from "@vitnode/api/features/define";
import type { FeatureRights } from "@vitnode/api/features/read";
import type { PublicPerson } from "@vitnode/api/lib/public-people";

/**
 * The app's features by name. The generated `src/generated/features.gen.ts`
 * fills it in, which is what types `useFeature("…")`.
 */
// oxlint-disable-next-line typescript/no-empty-object-type
export interface FeatureRegistry {}

// oxlint-disable-next-line typescript/no-redundant-type-constituents
export type FeatureName = keyof FeatureRegistry & string;

/** What every row a page shows has. */
export interface AnyRow {
  /** What the viewer may do: `update`, `remove` and each action. */
  can: FeatureRights;
  createdAt: string;
  id: number;
  /** In a table another one's `winner` names: whether this row won. */
  isWinner?: boolean;
  /** Who added it; `null` for a deleted account and for starting rows. */
  user: null | PublicPerson;
  userId: null | number;
}

/** A table of the feature, to pass to `Rows` and `Create`. */
export interface FeatureTable<Row extends AnyRow = AnyRow> {
  feature: string;
  name: string;
  /** Only for its type. */
  readonly row?: Row;
}

/** The rows of `row` in another table, e.g. `group.members`. */
export interface FeatureRelation<
  Row extends AnyRow = AnyRow,
> extends FeatureTable<Row> {
  /** Whether one waits for a yes here, and not everywhere: a private group. */
  asks: boolean;
  /** The mean of their `rating()`, `null` without one or before the first. */
  average: null | number;
  /** Whether the viewer may add one now. */
  can: boolean;
  /** Whether the row takes no more of them, by the `where` of their `ref`. */
  closed: boolean;
  count: number;
  /** Whether the limit is reached. */
  full: boolean;
  /** The newest 50, oldest first. */
  items: Row[];
  max: null | number;
  /** How many of `max` are taken, which `count` rows may be more than one each of. */
  taken: number;
  /** The id of the viewer's own row here, e.g. their place in the group. */
  mine: null | number;
  /** The row these belong to, and the column that says so. */
  parent: { id: number; key: string; title: string };
  /** Why `can` is false, when a condition of the feature says so. */
  why: null | string;
}

/** The tables with a column that refers to `Name`. */
type ChildNames<Tables extends FeatureTables, Name extends keyof Tables> = {
  [Child in keyof Tables]: Name extends ReferencedBy<Tables, Child>
    ? Child
    : never;
}[keyof Tables];

/** The tables the columns of `Child` refer to. */
type ReferencedBy<Tables extends FeatureTables, Child extends keyof Tables> = {
  [Key in keyof Tables[Child]]: Tables[Child][Key] extends Column<
    unknown,
    infer Target
  >
    ? Target
    : never;
}[keyof Tables[Child]];

/** How many levels of related rows a row comes with. */
interface Deeper {
  1: 0;
  2: 1;
}

/** One row, as `Rows` gives it to its children. */
export type FeatureRow<
  Tables extends FeatureTables,
  Name extends keyof Tables,
  Depth extends 0 | 1 | 2 = 2,
> = AnyRow &
  FeatureRowValues<Tables, Name> &
  (Depth extends 1 | 2
    ? {
        [Child in ChildNames<Tables, Name>]: FeatureRelation<
          FeatureRow<Tables, Child, Deeper[Depth]>
        >;
      }
    : unknown);

/** What `useFeature` returns. */
// oxlint-disable-next-line typescript/consistent-type-definitions
export type FeatureTablesOf<Name extends FeatureName> = {
  [Table in keyof TablesOf<FeatureRegistry[Name]> & string]: FeatureTable<
    FeatureRow<TablesOf<FeatureRegistry[Name]>, Table>
  >;
};
