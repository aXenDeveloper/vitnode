import { useForm } from "@tanstack/react-form";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { Form } from "./form";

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
