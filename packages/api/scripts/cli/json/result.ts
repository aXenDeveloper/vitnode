/**
 * The one JSON shape every `--json` command prints.
 *
 * Version 1 is a contract: fields are only ever added. Removing or renaming
 * one, or changing what it means, needs a new `schemaVersion`.
 */
export const RESULT_SCHEMA_VERSION = 1;

/** One warning or error. */
export interface ResultIssue {
  /** Stable, dotted and lowercase, e.g. `doctor.build_output`. Match on this. */
  code: string;
  /** More lines about the same problem: what is wrong, where. */
  details?: readonly string[];
  /** One sentence for people. Its wording may change. */
  message: string;
  /** What to do about it, in words. Never a command built from project data. */
  nextStep?: string;
  /** The file or folder it is about, relative to the project root. */
  path?: string;
  /** The plugin it is about. */
  plugin?: string;
}

export interface ResultEnvelope {
  schemaVersion: typeof RESULT_SCHEMA_VERSION;
  /** The command's id, e.g. `inspect.routes`, or `null` when none was recognized. */
  command: null | string;
  /** Whether the command exited with `0`. */
  ok: boolean;
  /** The command's result. Kept when a check failed; `null` when there is none. */
  data: unknown;
  warnings: ResultIssue[];
  errors: ResultIssue[];
}

/**
 * Where a command puts its typed result. Text mode ignores it: the command
 * renders the same data through its `ui`.
 */
export interface ResultCollector {
  error: (issue: ResultIssue) => void;
  /** Sets the command's `data`. Call it before throwing to keep partial results. */
  set: (data: unknown) => void;
  readonly snapshot: () => Pick<ResultEnvelope, "data" | "errors" | "warnings">;
  warn: (issue: ResultIssue) => void;
}

export const createResultCollector = (): ResultCollector => {
  let data: unknown = null;
  const errors: ResultIssue[] = [];
  const warnings: ResultIssue[] = [];

  return {
    error: issue => {
      errors.push(issue);
    },
    set: value => {
      data = value;
    },
    snapshot: () => ({ data, errors, warnings }),
    warn: issue => {
      warnings.push(issue);
    },
  };
};

/** The bytes a `--json` run writes to stdout: one object and a newline. */
export const serializeEnvelope = ({
  command,
  data,
  errors,
  ok,
  warnings,
}: Omit<ResultEnvelope, "schemaVersion">): string =>
  `${JSON.stringify(
    {
      schemaVersion: RESULT_SCHEMA_VERSION,
      command,
      ok,
      data: data ?? null,
      warnings,
      errors,
    } satisfies ResultEnvelope,
    null,
    2,
  )}\n`;
