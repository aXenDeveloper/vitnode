import type { SQL } from "drizzle-orm";

import type { RelatedField } from "./related-fields";
import type { RelationOptions } from "./relational-query";
import type { TableCommand } from "./table-commands";

import { relatedFields } from "./related-fields";
import { tableCommands } from "./table-commands";

export interface TableOptions<User> {
  table: string;
  columns: readonly string[];
  order?: RelationOptions<User>["order"];
  limit?: number;
  where: (scope: { user: User }) => SQL;
  commands: Record<string, TableCommand<User>>;
  related?: Record<string, RelatedField<User>>;
}

/** Compose SQL projections and insert commands without exposing rules to the browser. */
export function tableRelations<User>(
  options: TableOptions<User>,
): RelationOptions<User> {
  const { commands, related, ...query } = options;

  return {
    ...query,
    ...tableCommands({ commands, table: options.table, where: options.where }),
    ...(related && Object.keys(related).length
      ? { enrich: relatedFields(related) }
      : {}),
  };
}
