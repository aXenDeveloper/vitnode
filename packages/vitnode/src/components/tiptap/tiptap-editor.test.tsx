import type { Editor } from "@tiptap/react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";

import { AutoForm } from "@/components/form/auto-form";
import { SESSION_QUERY_KEY } from "@/tanstack/auth/state";

import { TipTapEditor } from "./tiptap-editor";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const UPLOADS = { files: true };

const paste = (editor: Editor, file: File) => {
  const event = {
    clipboardData: { files: [file], getData: () => "", types: ["Files"] },
  } as unknown as ClipboardEvent;

  return editor.view.someProp("handlePaste", handle =>
    handle(editor.view, event, editor.state.selection.content()),
  );
};

it("uploads a pasted file once the session allows it, and holds the submit back until then", async () => {
  const response = Promise.withResolvers<Response>();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => await response.promise),
  );
  const warning = vi.spyOn(toast, "warning");
  const onSubmit = vi.fn();
  const client = new QueryClient();
  let editor: Editor | null = null;
  const { container } = render(
    <QueryClientProvider client={client}>
      <AutoForm
        fields={[
          {
            component: ({ field }) => (
              <TipTapEditor
                onChange={field.onChange}
                onEditor={next => {
                  editor = next;
                }}
                uploads={UPLOADS}
                value={field.value}
              />
            ),
            id: "body",
          },
        ]}
        formSchema={z.object({ body: z.string().default("") })}
        onSubmit={onSubmit}
      />
    </QueryClientProvider>,
  );
  const submit = () => {
    const form = container.querySelector("form");
    if (form) fireEvent.submit(form);
  };
  await vi.waitFor(() => {
    expect(editor).not.toBeNull();
  });
  const current = editor as unknown as Editor;

  client.setQueryData(SESSION_QUERY_KEY, {
    user: { editorUploadKinds: ["attachment"] },
  });
  const file = new File(["x"], "notes.pdf", { type: "application/pdf" });
  await waitFor(() => {
    expect(paste(current, file)).toBe(true);
  });

  submit();
  expect(warning).toHaveBeenCalledOnce();

  await act(async () => {
    response.resolve(
      Response.json({
        id: 7,
        kind: "attachment",
        mimeType: "application/pdf",
        name: "notes.pdf",
        size: 1,
        url: "https://files.example/notes.pdf",
      }),
    );
    await response.promise;
  });
  await vi.waitFor(() => {
    submit();
    expect(onSubmit).toHaveBeenCalled();
  });
  expect(onSubmit.mock.calls[0]?.[0].body).toContain(
    "https://files.example/notes.pdf",
  );
});
