import { QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MultiLangLanguageContext } from "@/components/form/fields/multi-lang-language";
import { LanguagesProvider } from "@/components/languages-provider";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { createVitNodeQueryClient } from "@/lib/query-client";

import type { FileAlt } from "./file-alt-query";

import { FileAltContent } from "./file-alt-content";
import * as altQuery from "./file-alt-query";

const altOf = (en: null | string, pl: null | string): FileAlt => ({
  altPolicy: "automatic",
  languages: [
    ["en", "English", en] as const,
    ["pl", "Polski", pl] as const,
  ].map(([code, name, text]) => ({
    code,
    name,
    origin: text === null ? null : "human",
    stale: false,
    text,
    updatedAt: null,
  })),
});

const SAVED = { data: true } as const;
const FAILED = { error: { message: "", status: 500 } };

const setup = async (first: FileAlt) => {
  const stored = { current: first };
  const queryClient = createVitNodeQueryClient();
  queryClient.setQueryData(altQuery.fileAltQueryKey(3), first);
  vi.spyOn(altQuery, "fileAltQueryOptions").mockReturnValue({
    queryFn: async () => await Promise.resolve(stored.current),
    queryKey: altQuery.fileAltQueryKey(3),
  } as unknown as ReturnType<typeof altQuery.fileAltQueryOptions>);
  const save = vi.spyOn(altQuery, "saveFileAlt");
  const remove = vi.spyOn(altQuery, "removeFileAlt");
  const onSaved = vi.fn();

  const sheet = (language: string) => (
    <QueryClientProvider client={queryClient}>
      <LanguagesProvider
        languages={[
          { code: "en", name: "English" },
          { code: "pl", name: "Polski" },
        ]}
      >
        <Dialog open>
          <DialogContent>
            <MultiLangLanguageContext value={language}>
              <FileAltContent
                canEdit
                fileId={3}
                fileName="photo.png"
                onSaved={onSaved}
              />
            </MultiLangLanguageContext>
          </DialogContent>
        </Dialog>
      </LanguagesProvider>
    </QueryClientProvider>
  );
  const view = render(sheet("en"));
  const textboxOf = (language: string) => {
    view.rerender(sheet(language));

    return screen.getByRole<HTMLTextAreaElement>("textbox");
  };
  await screen.findByRole("textbox");

  return {
    onSaved,
    refetch: async () => {
      await act(async () => {
        await queryClient.invalidateQueries();
      });
    },
    remove,
    save,
    stored,
    textIn: (language: string) => textboxOf(language).value,
    type: (language: string, text: string) => {
      fireEvent.change(textboxOf(language), { target: { value: text } });
    },
  };
};

const press = (name: string) => {
  fireEvent.click(screen.getByRole("button", { name }));
};
const SAVE = "admin.system.files.alt.save";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("FileAltContent", () => {
  it("keeps the text of a language whose save failed, and sends only that one again", async () => {
    const { onSaved, save, stored, textIn, type } = await setup(
      altOf("A cat", "Kot"),
    );
    save.mockImplementation(async (_id, { languageCode }) => {
      if (languageCode === "pl") return await Promise.resolve(FAILED);
      stored.current = altOf("A black cat", "Kot");

      return await Promise.resolve(SAVED);
    });
    type("en", "A black cat");
    type("pl", "Czarny kot");

    press(SAVE);
    await waitFor(() => {
      expect(save).toHaveBeenCalledTimes(2);
    });
    await act(async () => {});
    expect(onSaved).not.toHaveBeenCalled();
    expect(textIn("en")).toBe("A black cat");
    expect(textIn("pl")).toBe("Czarny kot");

    save.mockClear();
    save.mockResolvedValue(SAVED);
    press(SAVE);
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledOnce();
    });
    expect(save).toHaveBeenCalledExactlyOnceWith(3, {
      languageCode: "pl",
      text: "Czarny kot",
    });
  });

  it("keeps other languages when one is handed back for a rewrite", async () => {
    const { remove, stored, textIn, type } = await setup(altOf("A cat", "Kot"));
    type("pl", "Czarny kot");
    type("en", "Unsaved");
    remove.mockImplementation(async () => {
      stored.current = altOf(null, "Kot");

      return await Promise.resolve(SAVED);
    });

    press("admin.system.files.alt.remove.button");

    await waitFor(() => {
      expect(textIn("en")).toBe("");
    });
    expect(textIn("pl")).toBe("Czarny kot");
  });

  it("does not write back an old text that changed meanwhile", async () => {
    const { onSaved, refetch, save, stored, textIn, type } = await setup(
      altOf(null, "Kot"),
    );
    save.mockResolvedValue(SAVED);
    type("pl", "Czarny kot");

    stored.current = altOf("Written by AI", "Kot");
    await refetch();
    expect(textIn("en")).toBe("Written by AI");
    press(SAVE);

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledOnce();
    });
    expect(save).toHaveBeenCalledExactlyOnceWith(3, {
      languageCode: "pl",
      text: "Czarny kot",
    });
  });
});
