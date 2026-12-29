import type { ContentDrafts } from "@vitnode/api/content/live/http";

import { act, render, screen } from "@testing-library/react";
import { CONTENT_DRAFT_AUTOSAVE_MS } from "@vitnode/api/content/live/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ContentFormSpec } from "@/content/admin/spec";

import { VitNodeWebSocketProvider } from "@/ws/provider";

import type { ContentFormTransport } from "../form/transport";
import type { ContentDraftSaveResult } from "./api";
import type { ContentLiveContextValue } from "./context";

import { ContentFormNavigationProvider } from "../form/navigation";
import { ContentFormTransportProvider } from "../form/transport";
import { useContentLive } from "./context";
import { ContentLiveRoot } from "./root";

const spec: ContentFormSpec = {
  contentTypeId: "test.note",
  defaultLocale: null,
  editorial: true,
  fields: [],
  permissionModule: "notes",
  pluginId: "@vitnode/example",
  sections: [],
  titleField: "title",
};

const row = { id: 7, title: "Stored" };
const drafts: ContentDrafts = {
  shared: {
    baseVersion: 1,
    updatedAt: "2026-01-01T00:00:00.000Z",
    updatedBy: null,
    values: { title: "Draft" },
  },
  translations: {},
};
const SAVED: ContentDraftSaveResult = {
  status: 200,
  updatedAt: "2026-01-01T00:01:00.000Z",
};
const FAILED: ContentDraftSaveResult = { error: "", status: 500 };

/** Never opens, so the session stays on HTTP. */
class SilentWebSocket {
  static readonly CLOSED = 3;
  static readonly CLOSING = 2;
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;

  readyState = SilentWebSocket.CONNECTING;

  close() {
    this.readyState = SilentWebSocket.CLOSED;
  }
}

const setup = async (
  overrides: Partial<ContentFormTransport> = {},
  formSpec: ContentFormSpec = spec,
) => {
  const saveDraft = vi.fn<ContentFormTransport["saveDraft"]>();
  const transport = {
    discardDraft: async () => await Promise.resolve({ status: 200 }),
    listLocks: async () => await Promise.resolve({ locks: [] }),
    readDraft: async () => await Promise.resolve({ drafts }),
    reloadRow: async () => await Promise.resolve({ row }),
    saveDraft,
    ...overrides,
  } as unknown as ContentFormTransport;
  const live: { current: ContentLiveContextValue | null } = { current: null };

  const Probe = () => {
    const value = useContentLive();

    return (
      <button
        onClick={() => {
          live.current = value;
        }}
        type="button"
      >
        {value?.status.failed ? "failed" : "fine"}
      </button>
    );
  };

  render(
    <VitNodeWebSocketProvider>
      <ContentFormNavigationProvider
        value={{ navigate: () => {}, refresh: () => {} }}
      >
        <ContentFormTransportProvider value={transport}>
          <ContentLiveRoot
            data={row}
            fallback={null}
            spec={formSpec}
            translations={[]}
          >
            {() => <Probe />}
          </ContentLiveRoot>
        </ContentFormTransportProvider>
      </ContentFormNavigationProvider>
    </VitNodeWebSocketProvider>,
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  act(() => {
    screen.getByRole("button").click();
  });
  if (!live.current) throw new Error("The live session did not open");
  const { autosave, discard } = live.current;

  return {
    discard: async () => {
      await act(async () => {
        await discard();
      });
    },
    edit: (field: string, value: unknown) => {
      act(() => {
        autosave.queue(field, null, value);
      });
    },
    /** What each save sent. */
    saves: () => saveDraft.mock.calls.map(([, , body]) => body.values),
    saveDraft,
    wait: async () => {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(CONTENT_DRAFT_AUTOSAVE_MS);
      });
    },
  };
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", SilentWebSocket);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("ContentLiveRoot autosave", () => {
  it("sends a value whose save failed with the next one", async () => {
    const { edit, saveDraft, saves, wait } = await setup();
    saveDraft.mockResolvedValueOnce(FAILED).mockResolvedValue(SAVED);

    edit("title", "Mine");
    await wait();
    expect(screen.getByText("failed")).toBeTruthy();

    edit("summary", "Short");
    await wait();

    expect(saves()).toEqual([
      { title: "Mine" },
      { summary: "Short", title: "Mine" },
    ]);
    expect(screen.getByText("fine")).toBeTruthy();
  });

  it("sends the newest value when the failed one was edited again", async () => {
    const { edit, saveDraft, saves, wait } = await setup();
    let fail: (result: ContentDraftSaveResult) => void = () => {};
    saveDraft
      .mockReturnValueOnce(
        new Promise(resolve => {
          fail = resolve;
        }),
      )
      .mockResolvedValue(SAVED);

    edit("title", "Mine");
    await wait();
    edit("title", "Mine, again");
    fail(FAILED);
    await wait();

    expect(saves()).toEqual([{ title: "Mine" }, { title: "Mine, again" }]);
  });

  it("does not send a refused field again", async () => {
    const { edit, saveDraft, saves, wait } = await setup();
    saveDraft
      .mockResolvedValueOnce({
        ...FAILED,
        rejection: { code: "CONTENT_FIELD_NOT_LOCKED", fields: ["title"] },
        status: 409,
      })
      .mockResolvedValue(SAVED);

    edit("title", "Mine");
    edit("summary", "Short");
    await wait();
    edit("body", "Text");
    await wait();

    expect(saves()[1]).toEqual({ body: "Text", summary: "Short" });
  });

  it("forgets a failed value once the draft is discarded", async () => {
    const { discard, edit, saveDraft, saves, wait } = await setup();
    let fail: (result: ContentDraftSaveResult) => void = () => {};
    saveDraft.mockReturnValueOnce(
      new Promise(resolve => {
        fail = resolve;
      }),
    );

    edit("title", "Mine");
    await wait();
    await discard();
    fail(FAILED);
    await wait();
    saveDraft.mockResolvedValue(SAVED);
    edit("summary", "Short");
    await wait();

    expect(saves()).toEqual([{ title: "Mine" }, { summary: "Short" }]);
  });

  it("saves a value put back while another save is on its way", async () => {
    const { edit, saveDraft, saves, wait } = await setup();
    let finish: (result: ContentDraftSaveResult) => void = () => {};
    saveDraft
      .mockReturnValueOnce(
        new Promise(resolve => {
          finish = resolve;
        }),
      )
      .mockResolvedValue(SAVED);

    edit("title", "Mine");
    await wait();
    edit("title", "Draft");
    finish(SAVED);
    await wait();

    expect(saves()).toEqual([{ title: "Mine" }, { title: "Draft" }]);
  });
});

it("opens the editor when the label of a drafted reference cannot be read", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);

  await setup(
    {
      loadOptions: async () => await Promise.reject(new Error("offline")),
      readDraft: async () =>
        await Promise.resolve({
          drafts: {
            shared: {
              baseVersion: 1,
              updatedAt: "2026-01-01T00:00:00.000Z",
              updatedBy: null,
              values: { category: 3 },
            },
            translations: {},
          },
        }),
    },
    {
      ...spec,
      fields: [
        {
          kind: "relation",
          name: "category",
        } as ContentFormSpec["fields"][number],
      ],
    },
  );

  expect(screen.getByText("fine")).toBeTruthy();
});
