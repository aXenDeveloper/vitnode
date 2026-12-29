import { useForm } from "@tanstack/react-form";
import { fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { Form, FormControl, FormField, setFormFieldError } from "./form";

it("keeps credentials out of native submission URLs before hydration", () => {
  const SignIn = () => {
    const form = useForm({ defaultValues: { password: "" } });
    return (
      <Form form={form}>
        <input type="password" name="password" />
      </Form>
    );
  };
  const page = document.createElement("div");
  page.innerHTML = renderToStaticMarkup(<SignIn />);
  expect(page.querySelector("form")?.getAttribute("method")).toBe("post");
});

it("focuses the failing form when a page and dialog share a field name", () => {
  const Example = ({ label }: { label: string }) => {
    const form = useForm({ defaultValues: { title: "" } });

    return (
      <Form form={form}>
        <FormField
          name="title"
          render={() => (
            <FormControl>
              <input aria-label={label} />
            </FormControl>
          )}
        />
        <button
          onClick={() => setFormFieldError(form, "title", "Taken")}
          type="button"
        >
          {label}
        </button>
      </Form>
    );
  };

  render(
    <>
      <Example label="Page" />
      <Example label="Dialog" />
    </>,
  );

  const first = screen.getByRole("textbox", { name: "Page" });
  const second = screen.getByRole("textbox", { name: "Dialog" });
  expect(first.id).not.toBe(second.id);
  expect(first.getAttribute("aria-describedby")).not.toBe(
    second.getAttribute("aria-describedby"),
  );
  fireEvent.click(screen.getByRole("button", { name: "Dialog" }));
  expect(document.activeElement).toBe(second);
});
