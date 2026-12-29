import { render } from "@testing-library/react";
import { expect, it } from "vitest";

import { StorageMeter } from "./storage-meter";

it("keeps the true usage readable when a reduced quota is exceeded", () => {
  const { getByRole, rerender } = render(
    <StorageMeter label="Files" limitBytes={2048} usedBytes={1024} />,
  );
  const meter = getByRole("meter", { name: "Files" });
  expect(meter.getAttribute("aria-valuenow")).toBe("1024");
  expect(meter.getAttribute("aria-valuemax")).toBe("2048");

  rerender(<StorageMeter label="Files" limitBytes={512} usedBytes={1024} />);
  expect(meter.getAttribute("aria-valuenow")).toBe("512");
  expect(meter.getAttribute("aria-valuetext")).toBe("1 KB / 512 B");
});

it("shows usage alone without a positive quota", () => {
  const { getByText, queryByRole } = render(
    <StorageMeter label="Files" limitBytes={null} usedBytes={3072} />,
  );
  expect(getByText("3 KB")).toBeTruthy();
  expect(queryByRole("meter")).toBeNull();
});
