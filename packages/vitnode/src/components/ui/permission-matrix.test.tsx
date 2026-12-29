import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { PermissionMatrix } from "./permission-matrix";

it("requests changes only for the editable grant, keeping saved and locked cells intact", () => {
  const onChange = vi.fn();
  const saved = new Set(["read"]);
  const draft = new Set<string>();
  render(
    <PermissionMatrix
      columns={[
        { granted: saved, id: "saved", label: "Saved" },
        {
          granted: draft,
          id: "draft",
          label: "Draft",
          locked: new Set(["publish"]),
          onChange,
        },
      ]}
      label="Articles"
      rows={[
        { key: "read", label: "Read articles" },
        {
          description: "Requires read access",
          key: "publish",
          label: "Publish articles",
        },
      ]}
    />,
  );

  fireEvent.click(
    screen.getByRole("checkbox", {
      checked: true,
      name: "Read articles, Saved",
    }),
  );
  fireEvent.click(
    screen.getByRole("checkbox", { name: "Publish articles, Draft" }),
  );
  expect(onChange).not.toHaveBeenCalled();

  fireEvent.click(
    screen.getByRole("checkbox", {
      checked: false,
      name: "Read articles, Draft",
    }),
  );
  expect(onChange).toHaveBeenCalledExactlyOnceWith("read", true);
  expect(draft.size).toBe(0);
  expect(saved).toEqual(new Set(["read"]));
});
