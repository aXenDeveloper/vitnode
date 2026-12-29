import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
} from "@tanstack/react-router";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LanguagesProvider } from "@/components/languages-provider";
import { AdminStaffPermissionProvider } from "@/components/staff-permission/provider";
import { createVitNodeQueryClient } from "@/lib/query-client";

import type {
  AdminLegalDraft,
  AdminLegalOverview,
  AdminLegalVersion,
} from "./legal-admin-query";

import * as legalQuery from "./legal-admin-query";
import { LegalEditor } from "./legal-editor";
import { LegalStatusTiles } from "./legal-status-tiles";

const translationOf = (
  title: string,
): AdminLegalDraft["translations"][number] => ({
  acceptanceLabel: "",
  body: {
    content: [{ content: [{ text: title, type: "text" }], type: "paragraph" }],
    type: "doc",
  },
  languageCode: "en",
  summary: "What changed",
  title,
});

const version = {
  acceptances: 0,
  action: "inform",
  campaign: null,
  effectiveAt: "2026-01-01T00:00:00.000Z",
  languages: ["en"],
  publishedAt: "2026-01-01T00:00:00.000Z",
  publishedBy: null,
  status: "effective",
  version: 1,
} as unknown as AdminLegalVersion;

const draft: AdminLegalDraft = {
  announcedVersion: null,
  effectiveAt: null,
  revision: 5,
  sourceVersion: null,
  termsAction: "inform",
  translations: [translationOf("My draft")],
  updatedAt: null,
  updatedBy: null,
};

const overview: AdminLegalOverview = {
  defaultLanguageCode: "en",
  documents: [
    {
      draft: { ...draft, languages: ["en"] },
      effective: version,
      kind: "privacy",
      upcoming: null,
      versions: [version],
    },
  ],
  emailConfigured: true,
  serverNow: "2026-02-01T00:00:00.000Z",
};

const setup = async () => {
  const save = vi.spyOn(legalQuery, "saveAdminLegalDraft");
  const queryClient = createVitNodeQueryClient();
  queryClient.setQueryData(
    legalQuery.adminLegalVersionQueryOptions("privacy", 1).queryKey,
    { ...version, translations: [translationOf("Version one")] } as never,
  );
  // Stands in for the refetch after a save.
  vi.spyOn(queryClient, "query").mockImplementation(
    async options =>
      (await Promise.resolve(
        queryClient.getQueryData(options.queryKey) ?? draft,
      )) as never,
  );

  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute(),
  });

  render(
    <RouterContextProvider router={router}>
      <QueryClientProvider client={queryClient}>
        <LanguagesProvider languages={[{ code: "en", name: "English" }]}>
          <AdminStaffPermissionProvider value={{ permissions: [], root: true }}>
            <LegalEditor draft={draft} kind="privacy" overview={overview} />
          </AdminStaffPermissionProvider>
        </LanguagesProvider>
      </QueryClientProvider>
    </RouterContextProvider>,
  );
  await screen.findByDisplayValue("My draft");

  const openStartFrom = () => {
    fireEvent.click(
      screen.getByRole("button", {
        name: "admin.system.legal.editor.start_from_button",
      }),
    );
  };

  return { openStartFrom, save };
};

const LOAD = "admin.system.legal.editor.start_load";
const UNSAVED = "admin.system.legal.editor.unsaved_changes";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("LegalEditor with a version loaded into the draft", () => {
  it("counts the loaded text as unsaved", async () => {
    const { openStartFrom } = await setup();
    expect(screen.queryByText(UNSAVED)).toBeNull();

    openStartFrom();
    fireEvent.click(await screen.findByRole("button", { name: LOAD }));
    await screen.findByDisplayValue("Version one");

    expect(screen.getByText(UNSAVED)).toBeTruthy();
    openStartFrom();
    expect(
      await screen.findByText("admin.system.legal.editor.start_replaces"),
    ).toBeTruthy();
  });

  it("saves the loaded text before announcing, and stops when that fails", async () => {
    const { openStartFrom, save } = await setup();
    save.mockResolvedValue({ error: { message: "", status: 500 } });
    openStartFrom();
    fireEvent.click(await screen.findByRole("button", { name: LOAD }));
    await screen.findByDisplayValue("Version one");

    fireEvent.click(
      screen.getAllByRole("button", {
        name: "admin.system.legal.review.announce",
      })[0],
    );

    await waitFor(() => {
      expect(save).toHaveBeenCalledOnce();
    });
    await act(async () => {});
    expect(save.mock.calls[0][1]).toMatchObject({
      revision: 5,
      translations: [{ title: "Version one" }],
    });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText(UNSAVED)).toBeTruthy();
  });

  it("opens the announcement once the loaded text is saved", async () => {
    const { openStartFrom, save } = await setup();
    save.mockResolvedValue({ data: { revision: 6 } });
    openStartFrom();
    fireEvent.click(await screen.findByRole("button", { name: LOAD }));
    await screen.findByDisplayValue("Version one");

    fireEvent.click(
      screen.getAllByRole("button", {
        name: "admin.system.legal.review.announce",
      })[0],
    );

    expect(await screen.findByRole("alertdialog")).toBeTruthy();
    expect(screen.queryByText(UNSAVED)).toBeNull();
  });
});

describe("LegalStatusTiles", () => {
  it.each(["terms", "privacy"] as const)(
    "keeps %s help separate from the named progress bar",
    kind => {
      const effective: AdminLegalVersion = {
        ...version,
        action: kind === "terms" ? "require" : "inform",
        acceptances: 1,
        deliveries: {
          accepted: 1,
          attempted: 0,
          failed: 0,
          queued: 1,
          skipped: 0,
        },
      };
      render(
        <LegalStatusTiles
          document={{ ...overview.documents[0], kind, effective }}
          onOpenVersion={vi.fn()}
          serverNow={overview.serverNow}
        />,
      );

      const label = kind === "terms" ? /accepted_of/ : /emails_sent/;
      const bar = screen.getByRole("progressbar", { name: label });
      const help = screen.getByRole("button", { name: label });
      expect(bar.getAttribute("aria-valuenow")).toBe("50");
      expect(bar.contains(help)).toBe(false);
    },
  );
});
