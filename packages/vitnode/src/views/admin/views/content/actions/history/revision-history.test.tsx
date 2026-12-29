import type {
  ContentRevisionDetail,
  ContentRevisionMeta,
} from "@vitnode/api/content/revisions";

import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { IntlProvider } from "use-intl";
import { describe, expect, it, vi } from "vitest";

import type { ContentFormSpec } from "@/content/admin/spec";

import { createVitNodeQueryClient } from "@/lib/query-client";

import type { ContentEditorialTransport } from "../editorial-transport";

import { ContentFormNavigationProvider } from "../../form/navigation";
import { ContentEditorialTransportProvider } from "../editorial-transport";
import { RevisionHistory } from "./revision-history";

const spec: ContentFormSpec = {
  contentTypeId: "test.note",
  defaultLocale: null,
  editorial: true,
  fields: [
    {
      kind: "text",
      label: "Title",
      localized: false,
      name: "title",
      nullable: false,
      required: true,
    },
  ],
  permissionModule: "notes",
  pluginId: "@vitnode/example",
  sections: [],
  titleField: "title",
};

const revision = (id: number): ContentRevisionMeta => ({
  actorName: null,
  actorRoleColor: null,
  actorRolePrefix: null,
  actorType: "system",
  actorUserId: null,
  changedFields: ["title"],
  createdAt: new Date(2020, 0, id),
  id,
  operation: id === 1 ? "create" : "update",
  restoredFromRevisionId: null,
  version: id,
});

const page = (ids: number[], endCursor: null | number = null) => ({
  edges: ids.map(revision),
  pageInfo: { endCursor, hasNextPage: endCursor !== null },
});
const failedPage = { ...page([]), error: "Bad gateway" };

const getRevision = async (
  _contentTypeId: string,
  _itemId: unknown,
  id: number,
) =>
  await Promise.resolve({
    revision: {
      ...revision(id),
      snapshot: { fields: { title: `Title ${id}` } },
    } as unknown as ContentRevisionDetail,
  });

const setup = (
  transport: Partial<ContentEditorialTransport>,
  locales?: string[],
) => {
  const queryClient = createVitNodeQueryClient();
  const open = () =>
    render(
      <IntlProvider locale="en" messages={{}} timeZone="UTC">
        <QueryClientProvider client={queryClient}>
          <ContentFormNavigationProvider
            value={{ navigate: () => {}, refresh: () => {} }}
          >
            <ContentEditorialTransportProvider
              value={{ getRevision, ...transport } as ContentEditorialTransport}
            >
              <RevisionHistory
                contentTypeId="test.note"
                currentVersion={1}
                id={7}
                permissionModule="notes"
                pluginId="@vitnode/example"
                singular="Note"
                locales={locales}
                spec={locales ? { ...spec, defaultLocale: "en" } : spec}
                title="A note"
              />
            </ContentEditorialTransportProvider>
          </ContentFormNavigationProvider>
        </QueryClientProvider>
      </IntlProvider>,
    );

  return { open };
};

const showChanges = async (index: number) => {
  const buttons = await screen.findAllByRole("button", {
    name: /show_changes/,
  });
  fireEvent.click(buttons[index]);
};

const LOAD_FAILED = "core.content.history.load_failed";
const LIST_LOAD_FAILED = "core.content.history.list_load_failed";

describe("RevisionHistory", () => {
  it("opens the default language first and keeps shared fields separate", async () => {
    const listRevisions = vi.fn().mockResolvedValue(page([2, 1]));
    setup({ listRevisions }, ["en", "pl"]).open();
    await screen.findByText("v2");
    expect(listRevisions).toHaveBeenLastCalledWith(
      "test.note",
      7,
      undefined,
      "en",
    );
    fireEvent.click(screen.getByRole("button", { name: "pl" }));
    await waitFor(() => {
      expect(listRevisions).toHaveBeenLastCalledWith(
        "test.note",
        7,
        undefined,
        "pl",
      );
    });
    fireEvent.click(
      screen.getByRole("button", { name: "core.content.history.shared" }),
    );
    await waitFor(() => {
      expect(listRevisions).toHaveBeenLastCalledWith(
        "test.note",
        7,
        undefined,
        undefined,
      );
    });
  });
  it("compares the last loaded revision with one from the next page", async () => {
    const listRevisions = vi
      .fn()
      .mockResolvedValueOnce(page([3, 2], 2))
      .mockResolvedValue(page([1]));
    setup({ listRevisions }).open();

    await showChanges(1);

    expect(await screen.findByText("Title 1")).toBeTruthy();
    expect(screen.getByText("Title 2")).toBeTruthy();
    expect(listRevisions).toHaveBeenLastCalledWith(
      "test.note",
      7,
      2,
      undefined,
    );
  });

  it("retries only the missing snapshot and never shows a partial diff", async () => {
    let failed = true;
    const requested: number[] = [];
    setup({
      getRevision: async (contentTypeId, itemId, id) => {
        requested.push(id);
        return id === 1 && failed
          ? await Promise.resolve({ error: "Bad gateway" })
          : await getRevision(contentTypeId, itemId, id);
      },
      listRevisions: async () => await Promise.resolve(page([2, 1])),
    }).open();

    await showChanges(0);

    expect(await screen.findByText(LOAD_FAILED)).toBeTruthy();
    expect(screen.queryByText("Title 2")).toBeNull();

    failed = false;
    requested.length = 0;
    fireEvent.click(
      screen.getByRole("button", { name: "core.global.errors.try_again" }),
    );

    expect(await screen.findByText("Title 1")).toBeTruthy();
    expect(screen.getByText("Title 2")).toBeTruthy();
    expect(requested).toEqual([1]);
  });

  it("offers a retry when the first page fails", async () => {
    const listRevisions = vi
      .fn()
      .mockResolvedValueOnce(failedPage)
      .mockResolvedValue(page([1]));
    setup({ listRevisions }).open();

    expect(await screen.findByText(LIST_LOAD_FAILED)).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "core.global.errors.try_again" }),
    );

    expect(await screen.findByText("v1")).toBeTruthy();
  });

  it("does not report an empty timeline after a failed refresh", async () => {
    const listRevisions = vi
      .fn()
      .mockResolvedValueOnce(page([]))
      .mockResolvedValueOnce(failedPage)
      .mockResolvedValue(page([1]));
    const { open } = setup({ listRevisions });
    const view = open();
    await screen.findByText("core.content.history.empty");
    view.unmount();

    open();
    expect(await screen.findByText(LIST_LOAD_FAILED)).toBeTruthy();
    expect(screen.queryByText("core.content.history.empty")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "core.global.errors.try_again" }),
    );

    expect(await screen.findByText("v1")).toBeTruthy();
  });

  it("keeps Load more after the next page failed", async () => {
    const listRevisions = vi
      .fn()
      .mockResolvedValueOnce(page([3, 2], 2))
      .mockResolvedValueOnce(failedPage)
      .mockResolvedValue(page([1]));
    setup({ listRevisions }).open();
    const loadMore = { name: "core.content.history.load_more" };

    fireEvent.click(await screen.findByRole("button", loadMore));
    expect(await screen.findByText(LIST_LOAD_FAILED)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", loadMore));

    expect(await screen.findByText("v1")).toBeTruthy();
    expect(screen.queryByText(LIST_LOAD_FAILED)).toBeNull();
  });

  it("reads the timeline again when it is reopened", async () => {
    const listRevisions = vi
      .fn()
      .mockResolvedValueOnce(page([1]))
      .mockResolvedValue(page([2, 1]));
    const { open } = setup({ listRevisions });
    const view = open();
    await screen.findByText("v1");
    view.unmount();

    open();

    await waitFor(() => {
      expect(screen.getByText("v2")).toBeTruthy();
    });
  });
});
