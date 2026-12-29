import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { useSearchDialog } from "./use-search-dialog";

it("mounts on first use and keeps the palette mounted for exit and focus return", () => {
  const prepare = vi.fn().mockResolvedValue(undefined);
  const { result } = renderHook(() => useSearchDialog({ prepare }));

  expect(result.current.mounted).toBe(false);
  expect(result.current.open).toBe(false);
  expect(prepare).not.toHaveBeenCalled();

  act(() => result.current.toggleFromKeyboard(true));
  expect(result.current.mounted).toBe(true);
  expect(result.current.open).toBe(true);
  expect(result.current.dialogProps.className).toContain("transition-none");

  act(() => result.current.close());
  expect(result.current.mounted).toBe(true);
  expect(result.current.open).toBe(false);
  expect(result.current.dialogProps.className).not.toContain("transition-none");

  act(() => result.current.changeOpen(true));
  expect(result.current.open).toBe(true);
  expect(result.current.dialogProps.className).not.toContain("transition-none");
  expect(prepare).toHaveBeenCalledTimes(2);
});
