import type { ColumnSpec, RefWhere } from "./columns";
import type {
  AnyFeatureRow,
  FeatureGuard,
  FeatureLabels,
  ResolvedAction,
  ResolvedRule,
} from "./define";

type Action = ResolvedAction;

/** A `steps` or `decision` column of a table, and what changes it. */
export interface ResolvedSteps {
  /** The actions of the steps after the first, in order. */
  actions: readonly string[];
  /** The action that calls the row off. */
  cancel?: string;
  key: string;
  /** Rules only staff may use once the row has left its first step. */
  locked: readonly ("remove" | "update")[];
}

/** Names the table's own routes have. */
const TAKEN = ["create", "remove", "update"];

/** `Ready for pickup` → `readyForPickup`; empty when no letter of it can be kept. */
const actionName = (value: string): string => {
  const words = value
    .normalize("NFD")
    .replaceAll(/\p{M}/gu, "")
    .split(/[^A-Za-z\d]+/)
    .filter(word => word !== "");
  const name = words
    .map((word, index) =>
      index === 0
        ? word.toLowerCase()
        : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join("");

  return /^[a-z]/.test(name) ? name : "";
};

/** `Ready` inside a sentence; `VIP` and `In Transit` stay as they are. */
export const inSentence = (value: string): string =>
  /^\p{Lu}\P{Lu}+$/u.test(value) ? value.toLowerCase() : value;

const stepOf = (row: AnyFeatureRow, key: string): string => String(row[key]);

const already = (step: string): string => `It’s already ${inSentence(step)}`;

const stepAction = (
  key: string,
  steps: readonly string[],
  index: number,
  cancel: string | undefined,
): Action => {
  const before = steps[index - 1];

  return {
    by: "staff",
    if: ({ row }) => {
      const current = stepOf(row, key);
      if (current === before) return true;

      return current === cancel || steps.indexOf(current) >= index
        ? `${already(current)}.`
        : `First mark it as ${inSentence(before)}.`;
    },
    label: `Mark as ${inSentence(steps[index])}`,
    set: { [key]: steps[index] },
  };
};

const cancelAction = (
  key: string,
  steps: readonly string[],
  cancel: string,
  label: string,
): Action => ({
  by: "owner",
  confirm: "You can’t undo this.",
  if: ({ row, staff }) => {
    const current = stepOf(row, key);
    if (current === steps[0]) return true;
    if (current === cancel || current === steps.at(-1)) {
      return `${already(current)}.`;
    }

    return staff || `${already(current)}, so only staff can cancel it.`;
  },
  label,
  set: { [key]: cancel },
});

/** What a member reads about a row that `ref(…, { where })` leaves out. */
export const UNAVAILABLE = "This isn’t available right now.";

const decisionActions = (
  key: string,
  table: string,
  {
    decision: { also = {}, by = "staff", labels = {} } = {},
    steps: [waiting, approved, rejected] = [],
  }: ColumnSpec,
  columns: Readonly<Record<string, ColumnSpec>>,
): Record<"approve" | "reject" | "reopen", Action> => {
  const taken = Object.entries(also);
  const restored = Object.fromEntries(
    taken.map(([reference, values]): [string, RefWhere] => {
      const { where = {} } = columns[reference];

      return [
        reference,
        Object.fromEntries(
          Object.keys(values).map(name => [name, where[name]]),
        ),
      ];
    }),
  );
  const isFree = (row: AnyFeatureRow) =>
    Object.entries(restored).every(([reference, values]) => {
      const parent = row[reference] as AnyFeatureRow | null;

      return (
        parent === null ||
        Object.entries(values).every(([name, value]) => parent[name] === value)
      );
    });
  /** `parentOwner` lets authors change their rows, but not decide on them. */
  const decides =
    (isPossible: (row: AnyFeatureRow) => string | true): Action["if"] =>
    ({ row, staff, user }) =>
      !staff && row.userId === user.id
        ? "You can’t decide on your own."
        : isPossible(row);

  return {
    approve: {
      ...(taken.length === 0
        ? {}
        : {
            also: {
              ...also,
              [table]: { set: { [key]: rejected }, where: { [key]: waiting } },
            },
          }),
      by,
      if: decides(row => {
        if (stepOf(row, key) === approved) return `${already(approved)}.`;

        return isFree(row) || UNAVAILABLE;
      }),
      label: labels.approve ?? "Approve",
      set: { [key]: approved },
    },
    reject: {
      by,
      if: decides(
        row => stepOf(row, key) === waiting || `${already(stepOf(row, key))}.`,
      ),
      label: labels.reject ?? "Reject",
      set: { [key]: rejected },
    },
    reopen: {
      ...(taken.length === 0 ? {} : { also: restored }),
      by,
      if: decides(
        row =>
          stepOf(row, key) === approved || `It isn’t ${inSentence(approved)}.`,
      ),
      label: labels.reopen ?? "Undo approval",
      set: { [key]: waiting },
    },
  };
};

/**
 * The actions of a table's `steps` and `decision` columns, in the order they are used, around
 * those it declares itself. A declared one with the same name takes the place
 * of ours.
 */
export const withStepActions = (
  columns: Readonly<Record<string, ColumnSpec>>,
  own: Readonly<Record<string, Action>>,
  {
    labels,
    locked,
    table,
  }: { labels: FeatureLabels; table: string } & Pick<ResolvedSteps, "locked">,
): { actions: Record<string, Action>; steps: ResolvedSteps[] } => {
  const moves: Record<string, Action> = {};
  const cancels: Record<string, Action> = {};
  const nameFor = (key: string, value: string, fallback: string) => {
    const isFree = (name: string) =>
      name !== "" &&
      ![...TAKEN, ...Object.keys(moves), ...Object.keys(cancels)].includes(
        name,
      );

    return (
      [actionName(value), actionName(`${key} ${value}`)].find(isFree) ??
      fallback
    );
  };

  const resolved = Object.entries(columns).flatMap(
    ([key, column]): ResolvedSteps[] => {
      const { cancel, steps } = column;
      if (!steps) return [];
      if (column.decision) {
        Object.assign(moves, {
          ...decisionActions(key, table, column, columns),
          ...own,
        });

        return [{ actions: ["approve"], key, locked }];
      }
      const actions = steps.slice(1).map((step, index) => {
        const name = nameFor(key, step, `${key}${String(index + 2)}`);
        moves[name] = own[name] ?? stepAction(key, steps, index + 1, cancel);

        return name;
      });
      if (cancel === undefined) return [{ actions, key, locked }];
      const name = nameFor(key, "cancel", `${key}Cancel`);
      cancels[name] =
        own[name] ??
        cancelAction(key, steps, cancel, labels.cancel ?? "Cancel");

      return [{ actions, cancel: name, key, locked }];
    },
  );

  return { actions: { ...moves, ...own, ...cancels }, steps: resolved };
};

/** What a row's author reads when they try to change what staff work on. */
const inFirstStep =
  ({
    key,
    steps = [],
  }: Pick<ColumnSpec, "steps"> & {
    key: string;
  }): FeatureGuard<AnyFeatureRow> =>
  ({ row, staff }) =>
    staff ||
    stepOf(row, key) === steps[0] ||
    `${already(stepOf(row, key))}, so you can’t change it any more.`;

/** Closes `rule` to all but staff once one of the `steps` columns has moved on. */
export const closedAfterFirstStep = (
  rule: ResolvedRule,
  columns: Readonly<Record<string, ColumnSpec>>,
  steps: readonly ResolvedSteps[],
): ResolvedRule => {
  const guards = [
    ...(rule.if ? [rule.if] : []),
    ...steps.map(({ key }) => inFirstStep({ key, steps: columns[key].steps })),
  ];

  return {
    ...rule,
    if: args => {
      for (const guard of guards) {
        const answer = guard(args);
        if (answer !== true) return answer;
      }

      return true;
    },
  };
};
