import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { SettingsRow } from "./settings-row";

it("connects each setting to its own control and only describes controls with help text", () => {
  render(
    <ul>
      <SettingsRow description="For new replies" label="Sound">
        {control => <input {...control} type="checkbox" />}
      </SettingsRow>
      <SettingsRow label="Email">
        {control => <input {...control} type="checkbox" />}
      </SettingsRow>
    </ul>,
  );

  const sound = screen.getByRole("checkbox", {
    description: "For new replies",
    name: "Sound",
  });
  const email = screen.getByRole("checkbox", { name: "Email" });
  expect(email.hasAttribute("aria-describedby")).toBe(false);

  fireEvent.click(screen.getByText("Email"));
  expect(screen.getByRole("checkbox", { checked: true })).toBe(email);
  expect(screen.getByRole("checkbox", { checked: false })).toBe(sound);
});
