import { render } from "@testing-library/react";
import { expect, it } from "vitest";

import { StorageMeter, type StorageMeterLabels } from "./storage-meter";

const labels: StorageMeterLabels = {
  almostFull: "Almost full",
  free: size => <>{size} free</>,
  full: "Full",
  of: limit => `of ${limit}`,
  percentUsed: percent => <>{percent} used</>,
  used: "used",
};

it("keeps the true usage readable when a reduced quota is exceeded", () => {
  const { getByRole, rerender } = render(
    <StorageMeter
      label="Files"
      labels={labels}
      limitBytes={2048}
      usedBytes={1024}
    />,
  );
  const meter = getByRole("meter", { name: "Files" });
  expect(meter.getAttribute("aria-valuenow")).toBe("1024");
  expect(meter.getAttribute("aria-valuemax")).toBe("2048");

  rerender(
    <StorageMeter
      label="Files"
      labels={labels}
      limitBytes={512}
      usedBytes={1024}
    />,
  );
  expect(meter.getAttribute("aria-valuenow")).toBe("512");
  expect(meter.getAttribute("aria-valuetext")).toBe("1 KB / 512 B");
});

it("shows usage alone without a positive quota", () => {
  const { container, queryByRole } = render(
    <StorageMeter
      label="Files"
      labels={labels}
      limitBytes={null}
      usedBytes={3072}
    />,
  );
  expect(container.textContent).toContain("KB");
  expect(container.textContent).toContain("used");
  expect(container.textContent).not.toContain("free");
  expect(queryByRole("meter")).toBeNull();
});
