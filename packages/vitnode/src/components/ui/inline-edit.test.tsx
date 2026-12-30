import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { InlineEdit } from "./inline-edit";

const edit = () => screen.getByRole("button", { name: "Edit title" });
const save = () => screen.getByRole("button", { name: "core.global.save" });

describe("InlineEdit", () => {
  it("discards the draft on Escape and starts again from the latest value", () => {
    const onSave = vi.fn();
    const { rerender } = render(
      <InlineEdit label="Edit title" onSave={onSave} value="News" />,
    );

    fireEvent.click(edit());
    const input = screen.getByRole("textbox", { name: "Edit title" });
    fireEvent.change(input, { target: { value: "Sports" } });
    fireEvent.keyDown(input, { key: "Escape" });

    expect(document.activeElement).toBe(edit());
    rerender(<InlineEdit label="Edit title" onSave={onSave} value="Arts" />);
    fireEvent.click(edit());
    expect(screen.getByDisplayValue("Arts")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: " Arts " },
    });
    fireEvent.click(save());
    expect(document.activeElement).toBe(edit());
    expect(onSave).not.toHaveBeenCalled();
  });

  it("shows the new value while it saves and reopens the draft after a refusal", async () => {
    const request = Promise.withResolvers<string>();
    const onSave = vi
      .fn<(next: string) => Promise<boolean | string>>()
      .mockReturnValueOnce(request.promise);
    render(<InlineEdit label="Edit title" onSave={onSave} value="News" />);

    fireEvent.click(edit());
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: " Arts " },
    });
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });

    expect(onSave).toHaveBeenCalledWith("Arts");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText("Arts")).toBeTruthy();
    fireEvent.click(edit());
    expect(screen.queryByRole("textbox")).toBeNull();

    await act(async () => {
      request.resolve("This title is taken.");
      await request.promise;
    });

    expect(screen.getByRole<HTMLTextAreaElement>("textbox").value).toBe(
      " Arts ",
    );
    expect(screen.getByRole("alert").textContent).toBe("This title is taken.");
    onSave.mockResolvedValueOnce(true);
    fireEvent.click(save());
    expect(await screen.findByRole("button", { name: "Edit title" })).toBe(
      document.activeElement,
    );
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it("saves on blur, or keeps the draft open when a save must be deliberate", () => {
    const onSave = vi.fn(() => true);
    const props = { label: "Edit title", onSave, value: "News" };
    const { rerender } = render(<InlineEdit {...props} saveOnBlur={false} />);

    fireEvent.click(edit());
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Arts" },
    });
    act(() => {
      screen.getByRole("textbox").blur();
    });
    expect(screen.getByDisplayValue("Arts")).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();

    rerender(<InlineEdit {...props} />);
    act(() => {
      screen.getByRole("textbox").focus();
      screen.getByRole("textbox").blur();
    });
    expect(onSave).toHaveBeenCalledWith("Arts");
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("removes the editor immediately if edit access is revoked", () => {
    const props = { label: "Edit title", onSave: vi.fn(), value: "News" };
    const { rerender } = render(<InlineEdit {...props} />);
    fireEvent.click(edit());

    rerender(<InlineEdit {...props} readOnly />);

    expect(screen.getByText("News")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});
