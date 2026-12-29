import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { z } from "zod";

import { AutoForm } from "../auto-form";
import { AutoFormCombobox } from "./combobox";

it("shows a failed lookup as an error that can be retried", async () => {
  const fetchData = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue([{ label: "News", value: "1" }]);
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <AutoForm
        fields={[
          {
            component: props => (
              <AutoFormCombobox
                {...props}
                fetchData={fetchData}
                id="category"
                label="Category"
                queryKey={["categories"]}
              />
            ),
            id: "category",
          },
        ]}
        formSchema={z.object({
          category: z
            .object({ label: z.string(), value: z.string() })
            .nullable()
            .default(null),
        })}
      />
    </QueryClientProvider>,
  );

  const input = screen.getByRole("combobox");
  fireEvent.focus(input);
  fireEvent.keyDown(input, { key: "ArrowDown" });
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("core.global.options_error");
  expect(screen.queryByText("core.global.results_not_found")).toBeNull();

  fireEvent.click(
    screen.getByRole("button", { name: "core.global.errors.try_again" }),
  );
  expect(await screen.findByRole("option", { name: "News" })).toBeDefined();
});
