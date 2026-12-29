import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { FilePreview } from "./file-preview";

it("retries a replacement thumbnail when the previous image failed", () => {
  const props = { mimeType: "image/png", name: "Cover" };
  const { rerender } = render(<FilePreview {...props} url="/old.png" />);

  fireEvent.error(screen.getByRole("img", { name: props.name }));
  expect(screen.queryByRole("img")).toBeNull();

  rerender(<FilePreview {...props} url="/new.png" />);
  expect(screen.getByRole("img").getAttribute("src")).toBe("/new.png");
});
