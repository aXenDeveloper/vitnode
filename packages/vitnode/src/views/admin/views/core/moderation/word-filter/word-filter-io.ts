import type {
  FilterAction,
  FilterMatch,
} from "@vitnode/api/lib/moderation/spam/const";

import {
  FILTER_ACTIONS,
  FILTER_MATCH,
  WORD_FILTER_LIMITS,
} from "@vitnode/api/lib/moderation/spam/const";
import {
  normalizeFilterPattern,
  wordFilterPatternIssue,
} from "@vitnode/api/lib/moderation/spam/matcher";

import { saveBlob } from "@/lib/save-blob";

import type { AdminWordFilter, AdminWordFilterInput } from "./word-filter-api";

/** What one import line becomes. */
export type WordFilterImportStatus = "duplicate" | "exists" | "invalid" | "new";

export interface WordFilterImportRow {
  input: AdminWordFilterInput;
  /** 1-based line (or JSON item) in the source. */
  line: number;
  /** The stored pattern, when it differs from what the line says. */
  normalized: null | string;
  status: WordFilterImportStatus;
}

export type WordFilterImportFormat = "csv" | "json" | "lines";

/** The export's columns, in order; the import reads the same names. */
export const WORD_FILTER_FILE_COLUMNS = [
  "pattern",
  "match",
  "action",
  "replacement",
  "applyToProfiles",
  "enabled",
] as const;

const splitCsvLine = (line: string): string[] => {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < line.length; index++) {
    const char = line[index];
    if (quoted) {
      if (char === '"' && line[index + 1] === '"') {
        cell += '"';
        index++;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === "," || char === ";") {
      cells.push(cell);
      cell = "";
    } else {
      cell += char;
    }
  }
  cells.push(cell);

  return cells.map(value => value.trim());
};

const readBoolean = (value: unknown, fallback: boolean): boolean => {
  if (typeof value === "boolean") return value;
  if (typeof value !== "string" || value === "") return fallback;

  return ["1", "on", "true", "yes"].includes(value.toLowerCase());
};

const readEnum = <T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T =>
  typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;

const inputOf = (
  raw: Record<string, unknown>,
  defaults: { action: FilterAction; match: FilterMatch },
): AdminWordFilterInput => ({
  action: readEnum(raw.action, FILTER_ACTIONS, defaults.action),
  applyToProfiles: readBoolean(raw.applyToProfiles, true),
  enabled: readBoolean(raw.enabled, true),
  match: readEnum(raw.match, FILTER_MATCH, defaults.match),
  pattern: typeof raw.pattern === "string" ? raw.pattern.trim() : "",
  replacement:
    typeof raw.replacement === "string" && raw.replacement !== ""
      ? raw.replacement
      : null,
});

const readSource = (
  text: string,
): {
  format: WordFilterImportFormat;
  items: { line: number; raw: Record<string, unknown> }[];
} => {
  const trimmed = text.trim();

  if (trimmed.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return {
          format: "json",
          items: parsed.map((item: unknown, index) => ({
            line: index + 1,
            raw:
              typeof item === "string"
                ? { pattern: item }
                : typeof item === "object" && item !== null
                  ? (item as Record<string, unknown>)
                  : {},
          })),
        };
      }
    } catch {
      // Not JSON after all: read it as lines.
    }
  }

  const lines = trimmed.split(/\r?\n/);
  const head = splitCsvLine(lines[0] ?? "").map(cell => cell.toLowerCase());
  if (head.includes("pattern")) {
    return {
      format: "csv",
      items: lines.slice(1).flatMap((line, index) => {
        if (line.trim() === "") return [];
        const cells = splitCsvLine(line);
        const raw: Record<string, unknown> = {};
        head.forEach((name, column) => {
          const key = WORD_FILTER_FILE_COLUMNS.find(
            candidate => candidate.toLowerCase() === name,
          );
          if (key) raw[key] = cells[column];
        });

        return [{ line: index + 2, raw }];
      }),
    };
  }

  return {
    format: "lines",
    items: lines.flatMap((line, index) =>
      line.trim() === "" || line.trim().startsWith("#")
        ? []
        : [{ line: index + 1, raw: { pattern: line } }],
    ),
  };
};

/**
 * Reads pasted or dropped text: a JSON array (of filters or plain strings), CSV
 * with a `pattern` header, or one word per line (`#` lines skipped). Lines that
 * do not set an action or match take `defaults`. Each row says whether it is
 * new, already saved, repeated above or invalid. Pure.
 */
export const parseWordFilterImport = (
  text: string,
  defaults: { action: FilterAction; match: FilterMatch },
  saved: readonly AdminWordFilter[],
): { format: WordFilterImportFormat; rows: WordFilterImportRow[] } => {
  const { format, items } = readSource(text);
  const keyOf = (pattern: string, match: FilterMatch) =>
    `${match}:${normalizeFilterPattern(pattern)}`;
  const savedKeys = new Set(saved.map(f => keyOf(f.pattern, f.match)));
  const seen = new Set<string>();

  return {
    format,
    rows: items.map(({ line, raw }) => {
      const input = inputOf(raw, defaults);
      const key = keyOf(input.pattern, input.match);
      const status: WordFilterImportStatus =
        wordFilterPatternIssue(input.pattern) !== null ||
        (input.replacement?.length ?? 0) >
          WORD_FILTER_LIMITS.replacementMaxLength
          ? "invalid"
          : seen.has(key)
            ? "duplicate"
            : savedKeys.has(key)
              ? "exists"
              : "new";
      if (status !== "invalid") seen.add(key);
      const normalized = normalizeFilterPattern(input.pattern);

      return {
        input,
        line,
        normalized:
          normalized === input.pattern.toLowerCase() ? null : normalized,
        status,
      };
    }),
  };
};

const csvCell = (value: boolean | null | string | undefined): string => {
  const text = value === null || value === undefined ? "" : String(value);

  return /[",;\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

/** The filters as CSV, header first. Pure. */
export const wordFiltersToCsv = (filters: readonly AdminWordFilter[]): string =>
  [
    WORD_FILTER_FILE_COLUMNS.join(","),
    ...filters.map(filter =>
      WORD_FILTER_FILE_COLUMNS.map(column => csvCell(filter[column])).join(","),
    ),
  ].join("\n");

/** The filters as a JSON array the import reads back. Pure. */
export const wordFiltersToJson = (
  filters: readonly AdminWordFilter[],
): string =>
  JSON.stringify(
    filters.map(filter =>
      Object.fromEntries(
        WORD_FILTER_FILE_COLUMNS.map(column => [column, filter[column]]),
      ),
    ),
    null,
    2,
  );

/** Downloads the filters as `word-filters-YYYY-MM-DD.csv` or `.json`. Browser only. */
export const downloadWordFilters = (
  filters: readonly AdminWordFilter[],
  format: "csv" | "json",
) => {
  const blob = new Blob(
    [format === "csv" ? wordFiltersToCsv(filters) : wordFiltersToJson(filters)],
    { type: format === "csv" ? "text/csv" : "application/json" },
  );
  saveBlob(
    blob,
    `word-filters-${new Date().toISOString().slice(0, 10)}.${format}`,
  );
};
