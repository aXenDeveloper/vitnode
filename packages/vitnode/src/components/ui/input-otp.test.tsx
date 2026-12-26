import { render } from "@testing-library/react";
import { OTPInputContext } from "input-otp";
import { expect, it } from "vitest";

import { InputOTPSlot } from "./input-otp";

const slot = (char: null | string) => (
  <OTPInputContext
    value={{
      isFocused: true,
      isHovering: false,
      slots: [
        { char, hasFakeCaret: false, isActive: true, placeholderChar: null },
      ],
    }}
  >
    <InputOTPSlot index={0} />
  </OTPInputContext>
);

it("replaces a digit immediately and never leaves the previous code on screen", () => {
  const { container, rerender } = render(slot("3"));
  rerender(slot("0"));
  expect(container.textContent).toBe("0");
  rerender(slot(null));
  expect(container.textContent).toBe("");
});
