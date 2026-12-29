import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { RecoveryCodes } from "./recovery-codes";

afterEach(cleanup);

it("requires a fresh acknowledgement when the codes are replaced", () => {
  const onDone = vi.fn();
  const view = (codes: readonly string[], isLeaving = false) => (
    <RecoveryCodes
      codes={codes}
      doneLabel="Done"
      isLeaving={isLeaving}
      listLabel="Recovery codes"
      onDone={onDone}
      savedLabel="I saved my codes"
    />
  );
  const first = ["aaaaa-bbbbb", "ccccc-ddddd"];
  const second = ["eeeee-fffff", "ggggg-hhhhh"];
  const { rerender } = render(view(first));
  const done = screen.getByRole("button", { name: "Done" });
  const saved = screen.getByRole("checkbox");

  fireEvent.click(saved);
  expect(done.hasAttribute("disabled")).toBe(false);

  rerender(view(second));
  expect(screen.queryByText(first[0])).toBeNull();
  expect(screen.getByText(second[0])).toBeTruthy();
  expect(saved.getAttribute("aria-checked")).toBe("false");
  fireEvent.click(done);
  expect(onDone).not.toHaveBeenCalled();

  fireEvent.click(saved);
  fireEvent.click(done);
  rerender(view(second, true));
  fireEvent.click(done);
  expect(onDone).toHaveBeenCalledOnce();
});
