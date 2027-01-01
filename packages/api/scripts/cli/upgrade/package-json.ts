import type { ObjectExpression } from "oxc-parser";

import type { Edit } from "../generate/ast";

import { ConfigError } from "../errors";
import {
  applyEdits,
  getProperty,
  objectValue,
  parseSource,
  unwrap,
} from "../generate/ast";

export interface RangeEdit {
  field: string;
  from: string;
  id: string;
  to: string;
}

const PREFIX = "export default ";

/** The object a `package.json` holds. Positions are off by `PREFIX`. */
const rootOf = (path: string, source: string): null | ObjectExpression => {
  const { program } = parseSource(`${path}.ts`, `${PREFIX}${source}`);
  const [statement] = program.body;
  const root =
    statement?.type === "ExportDefaultDeclaration" &&
    statement.declaration.type === "ObjectExpression"
      ? unwrap(statement.declaration)
      : null;

  return root?.type === "ObjectExpression" ? root : null;
};

const replaceValue = (
  { end, start }: { end: number; start: number },
  text: string,
): Edit => ({
  end: end - PREFIX.length,
  start: start - PREFIX.length,
  text: JSON.stringify(text),
});

/**
 * Replaces the scripts whose whole command is `from`. Their names, and every
 * other byte of the file, stay.
 */
export const replaceScripts = (
  path: string,
  source: string,
  from: string,
  to: string,
): string => {
  const root = rootOf(path, source);
  const scripts =
    root === null ? null : objectValue(getProperty(root, "scripts"));

  return applyEdits(
    source,
    (scripts?.properties ?? []).flatMap(entry =>
      entry.type === "Property" &&
      entry.value.type === "Literal" &&
      entry.value.value === from
        ? [replaceValue(entry.value, to)]
        : [],
    ),
  );
};

/**
 * Replaces version ranges in a `package.json` and leaves every other byte
 * alone: key order, indentation, line endings.
 *
 * @throws {ConfigError} when an entry isn't there or holds another range.
 */
export const editRanges = (
  path: string,
  source: string,
  edits: readonly RangeEdit[],
): string => {
  const root = rootOf(path, source);
  const changes = edits.map(({ field, from, id, to }): Edit => {
    const section =
      root === null ? null : objectValue(getProperty(root, field));
    const value = section === null ? null : getProperty(section, id)?.value;
    if (value?.type !== "Literal" || value.value !== from) {
      throw new ConfigError(`${path} doesn't declare ${id} as expected.`, {
        code: "upgrade.manifest_changed",
        hint: "Create a new plan, then review it again.",
      });
    }

    return replaceValue(value, to);
  });

  return applyEdits(source, changes);
};
