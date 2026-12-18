import { orderContentContainers } from "@vitnode/api/content/containers/tree";
import { expect, it } from "vitest";

import {
  checkContainerMove,
  containerChildCounts,
  containerParentTargets,
} from "./container-tree";

it.each(["manual", "alphabetical"] as const)(
  "offers only valid parents for whole subtrees in %s order",
  mode => {
    const rows = orderContentContainers(
      [null, 1, 2, 1, null, 5, 6, 5].map((parentId, index) => ({
        createdAt: "",
        id: index + 1,
        metadata: {},
        name: String(8 - index),
        parentId,
        position: index,
        slug: String(index),
        translations: {},
        updatedAt: "",
      })),
      mode,
    );
    const counts = containerChildCounts(rows);
    for (const maxDepth of [3, 4, 6]) {
      const rules = { hierarchy: true, maxDepth, mode };
      for (const row of rows) {
        const expected = rows.filter(
          ({ id }) =>
            id !== row.parentId &&
            checkContainerMove(
              rows,
              {
                id: row.id,
                parentId: id,
                position: counts.get(id) ?? 0,
              },
              rules,
            ).kind === "move",
        );
        expect(containerParentTargets(rows, row.id, rules)).toEqual(expected);
      }
    }
  },
);
