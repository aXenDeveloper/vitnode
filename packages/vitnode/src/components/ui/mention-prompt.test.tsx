import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { expect, it, vi } from "vitest";

import { MentionPrompt } from "./mention-prompt";

const Prompt = ({ submit }: { submit: () => void }) => {
  const [value, setValue] = React.useState("");

  return (
    <MentionPrompt
      emptyLabel="No results"
      label="Prompt"
      onSubmit={submit}
      onValueChange={setValue}
      suggestions={[
        { label: "Ada Lovelace", trigger: "@" },
        { label: "Alan", trigger: "@" },
        { keywords: "brief", label: "Summarize", trigger: "/" },
      ]}
      value={value}
    />
  );
};

it("completes at the caret and keeps the form value as plain text", () => {
  const submit = vi.fn();
  render(<Prompt submit={submit} />);
  const input = screen.getByRole<HTMLInputElement>("combobox");
  fireEvent.change(input, { target: { value: "For @a today" } });
  input.focus();
  input.setSelectionRange(6, 6);
  fireEvent.select(input);
  fireEvent.keyDown(input, { key: "ArrowUp" });
  expect(input.getAttribute("aria-activedescendant")).toBe(
    screen.getByRole("option", { selected: true }).id,
  );
  fireEvent.keyDown(input, { key: "Enter" });
  expect(input.value).toBe("For @Alan today");
  expect(input.selectionStart).toBe(10);
  expect(submit).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "/brief" } });
  fireEvent.click(screen.getByRole("option"));
  expect(input.value).toBe("/Summarize ");
  fireEvent.submit(input);
  expect(submit).toHaveBeenCalledOnce();
});

it("leaves emails, URLs, IME candidates and dismissed suggestions alone", () => {
  const submit = vi.fn();
  render(<Prompt submit={submit} />);
  const input = screen.getByRole<HTMLInputElement>("combobox");
  fireEvent.change(input, { target: { value: "a@a https://brief" } });
  expect(screen.queryByRole("listbox")).toBeNull();
  fireEvent.change(input, { target: { value: "@a" } });
  fireEvent.compositionStart(input);
  fireEvent.keyDown(input, { key: "Enter" });
  fireEvent.compositionEnd(input);
  expect(screen.getAllByRole("option")).toHaveLength(2);
  fireEvent.keyDown(input, { key: "Escape" });
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(input.value).toBe("@a");
  expect(submit).not.toHaveBeenCalled();
});
