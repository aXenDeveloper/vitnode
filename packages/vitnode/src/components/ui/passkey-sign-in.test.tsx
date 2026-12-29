import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { PasskeySignIn } from "./passkey-sign-in";

const labels = {
  label: "Sign in with a passkey",
  unsupportedHint: "Use a password on this device.",
};

describe("PasskeySignIn", () => {
  it("explains the fallback alongside an existing description without starting a prompt", () => {
    const onSignIn = vi.fn(async () => {});
    render(
      <>
        <span id="last">Last used</span>
        <PasskeySignIn
          {...labels}
          aria-describedby="last"
          isSupported={false}
          onSignIn={onSignIn}
        />
      </>,
    );

    const button = screen.getByRole("button", {
      description: "Last used Use a password on this device.",
    });
    fireEvent.click(button);
    expect(onSignIn).not.toHaveBeenCalled();
  });

  it("allows another attempt only after the current prompt settles", async () => {
    const prompt = Promise.withResolvers<void>();
    const onSignIn = vi.fn(() => prompt.promise);
    render(<PasskeySignIn {...labels} isSupported onSignIn={onSignIn} />);

    const button = screen.getByRole("button", { name: labels.label });
    fireEvent.click(button);
    expect(button.getAttribute("aria-busy")).toBe("true");
    fireEvent.click(button);
    expect(onSignIn).toHaveBeenCalledTimes(1);

    await act(async () => {
      prompt.resolve();
      await prompt.promise;
    });

    expect(button.hasAttribute("aria-busy")).toBe(false);
    await act(async () => {
      fireEvent.click(button);
      await prompt.promise;
    });
    expect(onSignIn).toHaveBeenCalledTimes(2);
  });
});
