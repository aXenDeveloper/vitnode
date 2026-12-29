import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";

import type { ContentFormSpec } from "@/content/admin/spec";
import type { ContentFormLayout } from "@/lib/plugin";

import { LanguagesProvider } from "@/components/languages-provider";
import { AdminStaffPermissionProvider } from "@/components/staff-permission/provider";

import type { ContentFormTransport } from "../form/transport";

import { useContentForm } from "../form/context";
import { ContentFormNavigationProvider } from "../form/navigation";
import { ContentFormTransportProvider } from "../form/transport";
import { ContentForm } from "./content-form";

const spec: ContentFormSpec = {
  contentTypeId: "test.note",
  defaultLocale: "en",
  editorial: true,
  fields: [
    {
      kind: "text",
      label: "Title",
      localized: true,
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

const stored = {
  edges: [
    {
      itemId: 7,
      languageId: 1,
      locale: "en",
      values: { title: "Stored title" },
      version: 3,
    },
  ],
};

type FormData = React.ComponentProps<typeof ContentForm>["data"];

const formElement = (
  transport: Partial<ContentFormTransport>,
  layout?: ContentFormLayout,
  data: FormData = { id: 7 },
  formSpec = spec,
) => (
  <QueryClientProvider client={new QueryClient()}>
    <AdminStaffPermissionProvider value={{ permissions: [], root: true }}>
      <LanguagesProvider languages={[{ code: "en", name: "English" }]}>
        <ContentFormNavigationProvider
          value={{ navigate: vi.fn(), refresh: vi.fn() }}
        >
          <ContentFormTransportProvider
            value={transport as ContentFormTransport}
          >
            <ContentForm
              data={data}
              layout={layout}
              presentation="page"
              singular="Note"
              spec={formSpec}
            />
          </ContentFormTransportProvider>
        </ContentFormNavigationProvider>
      </LanguagesProvider>
    </AdminStaffPermissionProvider>
  </QueryClientProvider>
);

const renderForm = (...args: Parameters<typeof formElement>) => {
  const view = render(formElement(...args));

  return {
    /** The same record, refetched. */
    refetch: (data: FormData) => {
      view.rerender(formElement(args[0], args[1], data, args[3]));
    },
  };
};

const sharedSpec: ContentFormSpec = {
  ...spec,
  defaultLocale: null,
  fields: [{ ...spec.fields[0], localized: false }],
};

const layoutWith = (listener: () => void) =>
  function Layout() {
    const { fields, onSaved } = useContentForm();
    React.useEffect(() => onSaved?.(listener), [onSaved]);

    return (
      <>
        {fields.title}
        <button type="submit">Save</button>
      </>
    );
  };

describe("ContentForm", () => {
  it("offers a retry instead of a form with the languages missing", async () => {
    const listTranslations = vi
      .fn<ContentFormTransport["listTranslations"]>()
      .mockResolvedValueOnce({ edges: [], error: "" })
      .mockResolvedValue(stored);

    renderForm({ listTranslations });

    expect((await screen.findByRole("alert")).textContent).toContain(
      "core.global.errors.internal_server_error",
    );
    expect(screen.queryByRole("textbox")).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: "core.global.errors.try_again" }),
    );

    expect(await screen.findByDisplayValue("Stored title")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    ["changed", { id: 7, version: 4 }],
    ["only marked as reviewed", { id: 7, unchanged: true }],
  ])("tells the layout about a save of a record %s", async (_case, saved) => {
    const listener = vi.fn();
    const editLocalized = vi.fn().mockResolvedValue({ status: 200, ...saved });
    // The title can appear before the layout subscribes to onSaved.
    // Flush the translation response and the subscription before clicking.
    await act(async () => {
      renderForm(
        {
          editLocalized,
          listTranslations: vi.fn().mockResolvedValue(stored),
        },
        layoutWith(listener),
      );
    });
    expect(screen.getByDisplayValue("Stored title")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(editLocalized).toHaveBeenCalledOnce();
      expect(listener).toHaveBeenCalledExactlyOnceWith({ itemId: 7 });
    });
  });

  it.each([
    ["Stored title", 4],
    ["Another writer", 3],
  ])(
    "checks translation versions after publish with %s on the server",
    async (title, version) => {
      const publish = vi.fn().mockResolvedValue({ version: 2 });
      const editLocalized = vi.fn().mockResolvedValue({ unchanged: true });
      const listTranslations = vi
        .fn()
        .mockResolvedValueOnce(stored)
        .mockResolvedValue({
          edges: [
            {
              ...stored.edges[0],
              values: { title },
              status: "published",
              version: 4,
            },
          ],
        });
      const Layout = () => {
        const { fields, publication } = useContentForm();
        return (
          <>
            {fields.title}
            <button
              type="button"
              onClick={() => void publication.transition?.("publish")}
            >
              Publish
            </button>
            <button type="submit">Save</button>
          </>
        );
      };
      renderForm({ publish, editLocalized, listTranslations }, Layout, {
        id: 7,
        version: 1,
      });
      fireEvent.change(await screen.findByDisplayValue("Stored title"), {
        target: { value: "Mine" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Publish" }));
      await waitFor(() => {
        expect(publish).toHaveBeenCalledOnce();
      });
      await act(async () => {});
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => {
        expect(editLocalized).toHaveBeenCalledOnce();
      });
      expect(editLocalized.mock.calls[0][3]).toEqual([
        { locale: "en", expectedVersion: version, values: { title: "Mine" } },
      ]);
    },
  );

  it("saves again after the languages could not be read back", async () => {
    const reread = {
      edges: [
        { ...stored.edges[0], values: { title: "First edit" }, version: 4 },
      ],
    };
    const editLocalized = vi
      .fn()
      .mockResolvedValueOnce({ id: 7, version: 1 })
      .mockResolvedValue({ id: 7, translations: reread.edges, version: 1 });
    const listTranslations = vi
      .fn<ContentFormTransport["listTranslations"]>()
      .mockResolvedValueOnce(stored)
      .mockResolvedValue(reread);
    renderForm(
      { editLocalized, listTranslations },
      layoutWith(() => {}),
    );
    const title = await screen.findByDisplayValue("Stored title");
    const save = async (value: string, times: number) => {
      fireEvent.change(title, { target: { value } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => {
        expect(editLocalized).toHaveBeenCalledTimes(times);
      });
    };

    await save("First edit", 1);
    await save("Second edit", 2);

    expect(listTranslations).toHaveBeenCalledTimes(2);
    expect(editLocalized.mock.calls.map(call => call[3])).toEqual([
      [{ expectedVersion: 3, locale: "en", values: { title: "First edit" } }],
      [{ expectedVersion: 4, locale: "en", values: { title: "Second edit" } }],
    ]);
  });

  it("does not report a save the server refused", async () => {
    const listener = vi.fn();
    const editLocalized = vi
      .fn()
      .mockResolvedValue({ error: "nope", status: 500 });
    renderForm(
      {
        editLocalized,
        listTranslations: vi.fn().mockResolvedValue(stored),
      },
      layoutWith(listener),
    );
    await screen.findByDisplayValue("Stored title");

    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(editLocalized).toHaveBeenCalledOnce();
    });
    expect(listener).not.toHaveBeenCalled();
  });

  describe("when the record is refetched while the form is open", () => {
    const opened = { id: 7, title: "Stored title", version: 3 };
    const layout = layoutWith(() => {});
    const conflict = {
      conflict: { code: "CONTENT_VERSION_CONFLICT", currentVersion: 4 },
      error: "conflict",
      status: 409,
    };

    it("saves unsaved changes against the version they were made on", async () => {
      const edit = vi.fn().mockResolvedValue(conflict);
      const { refetch } = renderForm({ edit }, layout, opened, sharedSpec);
      fireEvent.change(await screen.findByDisplayValue("Stored title"), {
        target: { value: "Mine" },
      });

      refetch({ id: 7, title: "Theirs", version: 4 });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(
        await screen.findByText("core.content.conflict.title"),
      ).toBeTruthy();
      expect(edit).toHaveBeenCalledExactlyOnceWith(
        "test.note",
        7,
        { title: "Mine" },
        3,
      );
    });

    it("takes the new row while nothing was changed", async () => {
      const edit = vi.fn().mockResolvedValue(conflict);
      const { refetch } = renderForm({ edit }, layout, opened, sharedSpec);
      await screen.findByDisplayValue("Stored title");

      refetch({ id: 7, title: "Theirs", version: 4 });
      fireEvent.change(await screen.findByDisplayValue("Theirs"), {
        target: { value: "Mine" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() => {
        expect(edit).toHaveBeenCalledWith("test.note", 7, { title: "Mine" }, 4);
      });
    });

    it.each([
      ["moves to its own publication", 4, 4],
      ["stays when someone else saved before it", 5, 3],
    ])("%s", async (_case, published, expected) => {
      const edit = vi.fn().mockResolvedValue(conflict);
      const publish = vi.fn().mockResolvedValue({ version: published });
      const Layout = () => {
        const { fields, publication } = useContentForm();

        return (
          <>
            {fields.title}
            <button
              onClick={() => void publication.transition?.("publish")}
              type="button"
            >
              Publish
            </button>
            <button type="submit">Save</button>
          </>
        );
      };
      renderForm({ edit, publish }, Layout, opened, sharedSpec);
      fireEvent.change(await screen.findByDisplayValue("Stored title"), {
        target: { value: "Mine" },
      });

      fireEvent.click(screen.getByRole("button", { name: "Publish" }));
      await waitFor(() => {
        expect(publish).toHaveBeenCalledOnce();
      });
      await act(async () => {});
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() => {
        expect(edit).toHaveBeenCalledWith(
          "test.note",
          7,
          { title: "Mine" },
          expected,
        );
      });
    });

    it("keeps what was typed while the lists of the new row are read", async () => {
      const reloadRow = vi
        .fn()
        .mockResolvedValueOnce({ row: { ...opened, items: [] } })
        .mockResolvedValue({
          row: { ...opened, items: [], title: "Theirs", version: 4 },
        });
      const { refetch } = renderForm({ reloadRow }, layout, opened, {
        ...sharedSpec,
        fields: [
          ...sharedSpec.fields,
          {
            fields: [],
            kind: "repeatable",
            label: "Items",
            localized: false,
            name: "items",
            nullable: false,
            required: false,
          },
        ],
      });
      const title = await screen.findByDisplayValue("Stored title");
      fireEvent.change(title, { target: { value: "Mine" } });

      refetch({ id: 7, title: "Theirs", version: 4 });
      expect(screen.getByDisplayValue("Mine")).toBe(title);

      await act(async () => {});
      expect(reloadRow).toHaveBeenCalledTimes(2);
      expect(screen.getByDisplayValue("Mine")).toBe(title);
    });
  });
});
