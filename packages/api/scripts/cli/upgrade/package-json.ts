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
  const { program } = parseSource(`${path}.ts`, `${PREFIX}${source}`);
  const [statement] = program.body;
  const root =
    statement?.type === "ExportDefaultDeclaration" &&
    statement.declaration.type === "ObjectExpression"
      ? unwrap(statement.declaration)
      : null;

  const changes = edits.map(({ field, from, id, to }): Edit => {
    const section =
      root?.type === "ObjectExpression"
        ? objectValue(getProperty(root, field))
        : null;
    const value = section === null ? null : getProperty(section, id)?.value;
    if (value?.type !== "Literal" || value.value !== from) {
      throw new ConfigError(`${path} doesn't declare ${id} as expected.`, {
        code: "upgrade.manifest_changed",
        hint: "Create a new plan, then review it again.",
      });
    }

    return {
      end: value.end - PREFIX.length,
      start: value.start - PREFIX.length,
      text: JSON.stringify(to),
    };
  });

  return applyEdits(source, changes);
};
