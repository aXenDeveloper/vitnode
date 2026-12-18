import { render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";

import { SlidingNumber } from "./sliding-number";

it("renders only the visible digits and an accessible label before hydration", () => {
  const formatter = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  });
  const html = renderToString(
    <SlidingNumber formatter={formatter} value={-1234.5} />,
  );
  const root = new DOMParser().parseFromString(html, "text/html");
  expect(
    root.querySelector("[data-slot=sliding-number-value]")?.textContent,
  ).toBe("-$1,234.50");
  expect(root.querySelector('[aria-hidden="true"]')?.textContent).toBe(
    "-$1,234.50",
  );
});

it("keeps just the visible faces when hydrating and updating with reduced motion", () => {
  vi.stubGlobal("matchMedia", () => ({
    addEventListener: vi.fn(),
    matches: true,
    removeEventListener: vi.fn(),
  }));
  try {
    const container = document.createElement("div");
    const count = <SlidingNumber value={9} />;
    container.innerHTML = renderToString(count);
    const { rerender } = render(count, { container, hydrate: true });

    expect(container.querySelector('[aria-hidden="true"]')?.textContent).toBe(
      "9",
    );
    rerender(<SlidingNumber value={10} />);
    expect(container.querySelector('[aria-hidden="true"]')?.textContent).toBe(
      "10",
    );
    expect(
      container.querySelector("[data-slot=sliding-number-value]")?.textContent,
    ).toBe("10");
  } finally {
    vi.unstubAllGlobals();
  }
});

it("still updates the visible count if the animation chunk cannot load", async () => {
  vi.doMock("./sliding-number-motion", () => {
    throw new Error("unavailable");
  });
  vi.stubGlobal("matchMedia", () => ({
    addEventListener: vi.fn(),
    matches: false,
    removeEventListener: vi.fn(),
  }));
  try {
    const { container, rerender } = render(<SlidingNumber value={9} />);
    await vi.dynamicImportSettled();
    rerender(<SlidingNumber value={10} />);
    expect(container.querySelector('[aria-hidden="true"]')?.textContent).toBe(
      "10",
    );
  } finally {
    vi.doUnmock("./sliding-number-motion");
    vi.unstubAllGlobals();
  }
});
