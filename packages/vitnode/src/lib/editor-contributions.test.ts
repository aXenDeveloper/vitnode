import { expect, it } from "vitest";

import { collectEditorContributions } from "./editor-contributions";

it("preserves order and refuses ambiguous registrations across plugins", () => {
  const plugin = { editorContributions: [{ id: "coffee.cup" }] };
  expect(
    collectEditorContributions([plugin], [{ id: "shop" }]).map(item => item.id),
  ).toEqual(["coffee.cup", "shop"]);
  expect(() => collectEditorContributions([plugin, plugin])).toThrow(
    "coffee.cup",
  );
  const mark = { coffee: () => null };
  expect(() =>
    collectEditorContributions(
      [],
      [
        { id: "a", marks: mark },
        { id: "b", marks: mark },
      ],
    ),
  ).toThrow("coffee");
});
