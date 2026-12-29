import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { ItemAutoFormComponentProps } from "../auto-form";

import { AutoForm } from "../auto-form";
import { AutoFormCheckbox } from "./checkbox";
import { AutoFormInput } from "./input";
import { AutoFormRadioGroup } from "./radio-group";
import { AutoFormSwitch } from "./switch";
import { AutoFormTextarea } from "./textarea";

describe("a text field with its own onChange", () => {
  it.each([
    ["input", AutoFormInput],
    ["textarea", AutoFormTextarea],
  ])("still updates the form: %s", async (_name, Field) => {
    const onChange = vi.fn();
    const onSubmit = vi.fn();
    render(
      <AutoForm
        fields={[
          {
            component: props => (
              <Field {...props} label="Name" onChange={onChange} />
            ),
            id: "name",
          },
        ]}
        formSchema={z.object({ name: z.string().default("") })}
        onSubmit={onSubmit}
      />,
    );

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Ada" } });
    expect(onChange).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button"));

    await vi.waitFor(() => {
      expect(onSubmit.mock.calls[0]?.[0]).toEqual({ name: "Ada" });
    });
  });
});

describe("a choice field with its own change handler", () => {
  const boolean = z.object({ value: z.boolean().default(false) });

  it.each([
    {
      chosen: true,
      component: (
        props: ItemAutoFormComponentProps,
        onChange: (value: unknown) => void,
      ) => (
        <AutoFormCheckbox {...props} label="On" onCheckedChange={onChange} />
      ),
      formSchema: boolean,
      role: "checkbox",
    },
    {
      chosen: true,
      component: (
        props: ItemAutoFormComponentProps,
        onChange: (value: unknown) => void,
      ) => <AutoFormSwitch {...props} label="On" onCheckedChange={onChange} />,
      formSchema: boolean,
      role: "switch",
    },
    {
      chosen: "b",
      component: (
        props: ItemAutoFormComponentProps,
        onChange: (value: unknown) => void,
      ) => (
        <AutoFormRadioGroup {...props} label="Pick" onValueChange={onChange} />
      ),
      formSchema: z.object({ value: z.enum(["a", "b"]).default("a") }),
      role: "radio",
    },
  ])(
    "still updates the form: $role",
    async ({ chosen, component, formSchema, role }) => {
      const onChange = vi.fn();
      const onSubmit = vi.fn();
      render(
        <AutoForm
          fields={[
            { component: props => component(props, onChange), id: "value" },
          ]}
          formSchema={formSchema as z.ZodObject}
          onSubmit={onSubmit}
        />,
      );

      const choice = screen.getAllByRole(role).at(-1);
      if (choice) fireEvent.click(choice);
      expect(onChange).toHaveBeenCalledWith(chosen, expect.anything());
      fireEvent.click(
        screen.getByRole("button", { name: "core.global.submit" }),
      );

      await vi.waitFor(() => {
        expect(onSubmit.mock.calls[0]?.[0]).toEqual({ value: chosen });
      });
    },
  );
});
