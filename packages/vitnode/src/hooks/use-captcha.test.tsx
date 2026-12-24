import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ThemeProvider } from "@/components/theme-provider";

import { useCaptcha } from "./use-captcha";

const renderCaptcha = (type: "cloudflare_turnstile" | "recaptcha_v3") =>
  renderHook(() => useCaptcha({ siteKey: "key", type }), {
    wrapper: ({ children }) => (
      <ThemeProvider forcedTheme="light">{children}</ThemeProvider>
    ),
  });

const loadScript = () => {
  act(() => {
    document.querySelector("script[src]")?.dispatchEvent(new Event("load"));
  });
};

afterEach(() => {
  delete window.turnstile;
});

describe("useCaptcha", () => {
  it("lets a form with reCAPTCHA be sent again after a submit", () => {
    const { result } = renderCaptcha("recaptcha_v3");
    expect(result.current.isReady).toBe(false);
    loadScript();
    expect(result.current.isReady).toBe(true);

    act(() => result.current.onReset());

    expect(result.current.isReady).toBe(true);
  });

  it("waits for a new Turnstile token after a submit", () => {
    let solve = (_token: string) => {};
    const reset = vi.fn();
    window.turnstile = {
      render: (_container, params) => {
        solve = params.callback;

        return "widget";
      },
      reset,
    };
    const { result } = renderCaptcha("cloudflare_turnstile");
    loadScript();
    act(() => solve("first"));
    expect(result.current.isReady).toBe(true);

    act(() => result.current.onReset());

    expect(reset).toHaveBeenCalledOnce();
    expect(result.current.isReady).toBe(false);
    act(() => solve("second"));
    expect(result.current.isReady).toBe(true);
  });
});
