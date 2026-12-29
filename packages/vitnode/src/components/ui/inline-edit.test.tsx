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

  it("locks a pending edit and keeps the draft for retry after a refused save", async () => {
    const request = Promise.withResolvers<boolean>();
    const onSave = vi
      .fn<(next: string) => Promise<boolean>>()
      .mockReturnValueOnce(request.promise);
    render(<InlineEdit label="Edit title" onSave={onSave} value="News" />);

    fireEvent.click(edit());
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: " Arts " } });
    fireEvent.click(save());

    expect(onSave).toHaveBeenCalledWith("Arts");
    expect(input.hasAttribute("readonly")).toBe(true);
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.getByRole("textbox")).toBe(input);

    await act(async () => {
      request.resolve(false);
      await request.promise;
    });

    expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe(" Arts ");
    expect(input.hasAttribute("readonly")).toBe(false);
    onSave.mockResolvedValueOnce(true);
    fireEvent.click(save());
    expect(await screen.findByRole("button", { name: "Edit title" })).toBe(
      document.activeElement,
    );
    expect(onSave).toHaveBeenCalledTimes(2);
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
