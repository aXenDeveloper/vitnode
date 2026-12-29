import { QueryClient } from "@tanstack/react-query";
import { defineEditablePage } from "@vitnode/api/content/editor/define";
import { afterEach, expect, it, vi } from "vitest";

import * as render from "../prerender";
import { loadPageWidgets } from "./load";
import { pageLayoutQueryKey } from "./query";

afterEach(() => {
  vi.restoreAllMocks();
});

it("warms the layout without hydrating a guest's editor permissions into shared HTML", async () => {
  vi.spyOn(render, "isSharedRenderRequest").mockReturnValue(true);
  const page = defineEditablePage({
    id: "example:post",
    permission: { module: "widgets", permission: "can_edit" },
    zones: { sidebar: { max: 10 } },
  });
  const client = new QueryClient();
  const read = vi.spyOn(client, "query").mockResolvedValue(null);

  await loadPageWidgets(client, page);

  expect(read).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ queryKey: pageLayoutQueryKey(page.id) }),
  );
});
