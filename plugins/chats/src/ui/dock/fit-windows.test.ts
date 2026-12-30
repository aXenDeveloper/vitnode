import { expect, it } from "vitest";

import type { DockWindow } from "@/client/dock-store";

import { fitWindows, windowCapacity } from "./fit-windows";

const window = (key: string, isMinimized = false): DockWindow => ({
  conversationId: 1,
  isMinimized,
  key,
  memberId: null,
});
const keys = (windows: readonly DockWindow[]) => windows.map(item => item.key);

it("shows at least one window and never more than three", () => {
  expect([200, 1000, 5000].map(width => windowCapacity(width, false))).toEqual([
    1, 2, 3,
  ]);
});

it("keeps the window used last when others no longer fit, in their order", () => {
  const { folded, shown } = fitWindows(
    { activeKey: "c", windows: ["a", "b", "c"].map(key => window(key)) },
    900,
  );

  expect(keys(shown)).toEqual(["a", "c"]);
  expect(keys(folded)).toEqual(["b"]);
});

it("never brings a minimized window back because there is room", () => {
  const { folded, shown } = fitWindows(
    { activeKey: null, windows: [window("a", true), window("b")] },
    5000,
  );

  expect(keys(shown)).toEqual(["b"]);
  expect(keys(folded)).toEqual(["a"]);
});

it("gives up a window for the rail once anything is folded", () => {
  // Wide enough for two windows, not for two windows and the rail.
  const width = 2 * 360 + 12 + 2 * 16;
  const open = [window("a"), window("b")];

  expect(
    keys(fitWindows({ activeKey: "a", windows: open }, width).shown),
  ).toEqual(["a", "b"]);
  expect(
    keys(
      fitWindows(
        { activeKey: "a", windows: [...open, window("c", true)] },
        width,
      ).shown,
    ),
  ).toEqual(["a"]);
});
