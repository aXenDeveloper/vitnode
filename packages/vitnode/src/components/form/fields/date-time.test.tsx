import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { z } from "zod";

import { AutoForm } from "../auto-form";
import { AutoFormDateTime } from "./date-time";

it("keeps the date while its year is typed digit by digit", () => {
  render(
    <AutoForm
      fields={[
        {
          component: props => <AutoFormDateTime {...props} label="Starts" />,
          id: "startsAt",
        },
      ]}
      formSchema={z.object({
        startsAt: z.string().default("2026-08-02T10:00:00.000Z"),
      })}
    />,
  );

  const input = screen.getByLabelText<HTMLInputElement>("Starts");
  // What the browser reports after the first digit of "2027".
  fireEvent.change(input, { target: { value: "0002-08-02T10:00" } });

  expect(input.getAttribute("value")).toBe("0002-08-02T10:00");
});
