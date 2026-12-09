import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { SiteNavigationModel } from "./resolve";

import { useDeferredSiteNavigation } from "./hooks";

const model = (...ids: string[]): SiteNavigationModel => ({
  bottomBar: [],
  header: ids.map(id => ({ href: `/${id}`, id, label: id })),
  origin: "published",
});

const Menu = ({ next }: { next: SiteNavigationModel }) => {
  const shown = useDeferredSiteNavigation(next);

  return (
    <>
      <nav>
        {shown.header.map(item => (
          <a data-nav-id={item.id} href={item.href} key={item.id}>
            {item.label}
          </a>
        ))}
      </nav>
      <button type="button">elsewhere</button>
    </>
  );
};

afterEach(() => {
  vi.useRealTimers();
});

describe("useDeferredSiteNavigation", () => {
  it("swaps at once while focus is not on a link the new menus drop", () => {
    const { rerender } = render(<Menu next={model("a", "b")} />);
    screen.getByText("a").focus();

    rerender(<Menu next={model("a", "c")} />);

    expect(screen.getByText("c")).toBeTruthy();
    expect(screen.queryByText("b")).toBeNull();
  });

  it("waits until focus leaves a link the new menus drop", async () => {
    vi.useFakeTimers();
    const { rerender } = render(<Menu next={model("a", "b")} />);
    screen.getByText("b").focus();

    rerender(<Menu next={model("a", "c")} />);
    expect(screen.getByText("b")).toBe(document.activeElement);
    expect(screen.queryByText("c")).toBeNull();

    screen.getByText("elsewhere").focus();
    await act(async () => {
      await vi.runAllTimersAsync();
    });

    expect(screen.queryByText("b")).toBeNull();
    expect(screen.getByText("c")).toBeTruthy();
  });
});
