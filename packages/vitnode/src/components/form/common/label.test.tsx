import { useForm } from "@tanstack/react-form";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { Form, FormControl, FormField } from "../../ui/form";
import { AutoFormLabel } from "./label";

it("keeps a recovery action outside the password field's accessible name", () => {
  const SignIn = () => {
    const form = useForm({ defaultValues: { password: "" } });

    return (
      <Form form={form}>
        <FormField
          name="password"
          render={() => (
            <>
              <AutoFormLabel labelRight={<button type="button">Reset</button>}>
                Password
              </AutoFormLabel>
              <FormControl>
                <input type="password" />
              </FormControl>
            </>
          )}
        />
      </Form>
    );
  };
  const page = document.createElement("div");
  page.innerHTML = renderToStaticMarkup(<SignIn />);
  const label = page.querySelector("label");
  expect(label?.textContent).toBe("Password");
  expect(label?.htmlFor).toBe(page.querySelector("input")?.id);
  expect(page.querySelector("button")?.textContent).toBe("Reset");
});
