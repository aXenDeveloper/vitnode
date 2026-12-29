import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TreeView } from "./tree-view";

const items = [
  {
    children: [
      { id: "posts", label: "Posts" },
      { disabled: true, id: "drafts", label: "Drafts" },
    ],
    id: "blog",
    label: "Blog",
  },
  { id: "forum", label: "Forum" },
];

const row = (name: string) => screen.getByRole("treeitem", { name });

describe("TreeView", () => {
  it("navigates only visible rows and keeps one tab stop when a branch closes", () => {
    const onSelect = vi.fn();
    render(<TreeView aria-label="Pages" items={items} onSelect={onSelect} />);
    const blog = row("Blog");
    expect(blog.tabIndex).toBe(0);
    fireEvent.keyDown(blog, { key: "ArrowRight" });
    expect(blog.getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(blog, { key: "ArrowRight" });
    const posts = row("Posts");
    expect(document.activeElement).toBe(posts);
    expect(posts.getAttribute("aria-level")).toBe("2");
    expect(blog.tabIndex).toBe(-1);
    fireEvent.keyDown(posts, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(blog);
    fireEvent.keyDown(blog, { key: "ArrowLeft" });
    expect(screen.queryByRole("treeitem", { name: "Posts" })).toBeNull();
    fireEvent.keyDown(blog, { key: "ArrowDown" });
    expect(document.activeElement).toBe(row("Forum"));
    expect(row("Forum").tabIndex).toBe(0);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("retains controlled selection across collapse and ignores disabled leaves", () => {
    const onSelect = vi.fn();
    render(
      <TreeView
        aria-label="Pages"
        defaultExpanded
        items={items}
        multiple
        onSelect={onSelect}
        selectedIds={["posts"]}
      />,
    );

    fireEvent.click(row("Blog"));
    fireEvent.keyDown(row("Blog"), { key: "Enter" });
    expect(row("Posts").getAttribute("aria-selected")).toBe("true");
    fireEvent.click(row("Drafts"));
    fireEvent.keyDown(row("Drafts"), { key: " " });
    fireEvent.keyDown(row("Posts"), { key: " " });
    expect(onSelect.mock.calls).toEqual([["posts"]]);
  });
});
