import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";

import type { AutoFormFileValue } from "./file";

import { AutoForm } from "../auto-form";
import { AutoFormFile } from "./file";
import { AutoFormFiles } from "./files";

afterEach(() => {
  vi.restoreAllMocks();
});

const stored: AutoFormFileValue = {
  id: 7,
  mimeType: "image/png",
  name: "cover.png",
  size: 1,
  url: "/cover.png",
};

it.each([
  {
    component: AutoFormFile,
    formSchema: z.object({ file: z.number().nullable().default(null) }),
    name: "one file",
    value: 7,
  },
  {
    component: AutoFormFiles,
    formSchema: z.object({ file: z.array(z.number()).default([]) }),
    name: "several files",
    value: [7],
  },
])(
  "does not submit while a file is uploading: $name",
  async ({ component: Field, formSchema, value }) => {
    const warning = vi.spyOn(toast, "warning");
    const onSubmit = vi.fn();
    const upload = Promise.withResolvers<AutoFormFileValue>();
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <AutoForm
          fields={[
            {
              component: props => (
                <Field
                  {...props}
                  maxBytes={1000}
                  maxItems={3}
                  onUpload={async () => await upload.promise}
                />
              ),
              id: "file",
            },
          ]}
          formSchema={formSchema as z.ZodObject}
          onSubmit={onSubmit}
        />
      </QueryClientProvider>,
    );
    const submit = () => {
      const form = container.querySelector("form");
      if (form) fireEvent.submit(form);
    };

    const input = container.querySelector("input[type=file]");
    if (!input) throw new Error("no file input");
    fireEvent.change(input, {
      target: { files: [new File(["x"], "cover.png", { type: "image/png" })] },
    });
    await screen.findByText(/file\.uploading/);

    submit();
    expect(warning).toHaveBeenCalledOnce();

    upload.resolve(stored);
    await vi.waitFor(() => {
      expect(screen.queryByText(/file\.uploading/)).toBeNull();
    });
    submit();
    await vi.waitFor(() => {
      expect(onSubmit).toHaveBeenCalledOnce();
    });
    expect(onSubmit.mock.calls[0]?.[0]).toEqual({ file: value });
  },
);
