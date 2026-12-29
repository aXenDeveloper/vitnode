import { act, fireEvent, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";

import * as downloads from "@/lib/save-blob";

import { Export } from "./export";

const error = { description: "Try again.", title: "Couldn’t export posts" };

describe("Export", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("writes only the requested columns in order and protects CSV cells", async () => {
    const save = vi.spyOn(downloads, "saveBlob").mockReturnValue(undefined);
    render(
      <Export
        csv={{
          columns: [
            { header: "Title", value: post => post.title },
            { header: "Views", value: post => post.views },
          ],
          fileName: "posts.csv",
          rows: [{ internal: "hidden", title: '=Łódź, "news"', views: 7 }],
        }}
        error={error}
      >
        Export posts
      </Export>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Export posts" }));
    expect(save).toHaveBeenCalledExactlyOnceWith(
      expect.any(Blob),
      "posts.csv",
      "attached",
    );
    const file = save.mock.calls[0]?.[0];
    expect(file?.type).toBe("text/csv;charset=utf-8");
    expect(await file?.text()).toBe(
      `"Title","Views"\r\n"'=Łódź, ""news""","7"`,
    );
  });

  it("ignores repeat clicks during the download and allows retry after a failure", async () => {
    const request = Promise.withResolvers<void>();
    const onExport = vi
      .fn<() => Promise<void>>()
      .mockReturnValueOnce(request.promise)
      .mockResolvedValue(undefined);
    const showError = vi.spyOn(toast, "error");
    render(
      <Export error={error} onExport={onExport}>
        Export posts
      </Export>,
    );

    const button = screen.getByRole("button", { name: "Export posts" });
    fireEvent.click(button);
    expect(button.getAttribute("aria-busy")).toBe("true");
    fireEvent.click(button);
    expect(onExport).toHaveBeenCalledTimes(1);

    await act(async () => {
      request.reject(new Error("Unavailable"));
      await Promise.resolve();
    });
    expect(showError).toHaveBeenCalledWith(error.title, {
      description: error.description,
    });
    expect(button.hasAttribute("aria-busy")).toBe(false);

    await act(async () => {
      fireEvent.click(button);
      await Promise.resolve();
    });
    expect(onExport).toHaveBeenCalledTimes(2);
    expect(showError).toHaveBeenCalledTimes(1);
  });
});
