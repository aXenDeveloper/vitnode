import type { Context, Next } from "hono";

import { HTTPException } from "hono/http-exception";

import type { VitNodeApiConfig } from "../vitnode.config";

import { describeError } from "../lib/error-details";

// A provider that hangs would otherwise hold the request (and its connection)
// open indefinitely. Five seconds is generous for a single verification call.
const CAPTCHA_VERIFY_TIMEOUT_MS = 5000;

interface CaptchaVerification {
  score: number;
  success: boolean;
}

const getResFromReCaptcha = async ({
  token,
  userIp,
  captchaConfig,
}: {
  captchaConfig: NonNullable<Pick<VitNodeApiConfig, "captcha">["captcha"]>;
  token: string;
  userIp: string;
}): Promise<CaptchaVerification> => {
  // An install that configured a captcha but no secret key cannot verify
  // anything. Said here rather than left to the provider to reject a malformed
  // request: the answer is the same either way, but only one of them is a
  // decision this code made on purpose.
  const { secretKey } = captchaConfig;
  if (!secretKey) {
    return { success: false, score: 0 };
  }

  if (captchaConfig.type === "cloudflare_turnstile") {
    // An error answer has `success: false` or no JSON: both fail the check.
    // react-doctor-disable-next-line react-doctor/no-fetch-response-used-without-status-check
    const res = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        body: JSON.stringify({
          secret: secretKey,
          response: token,
          remoteip: userIp,
        }),
        headers: {
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(CAPTCHA_VERIFY_TIMEOUT_MS),
      },
    );

    const data: { success: boolean } = await res.json();

    return {
      success: data.success,
      score: data.success ? 1 : 0,
    };
  }
  if (captchaConfig.type === "recaptcha_v3") {
    // A form body, not a query string: the client-supplied token cannot add
    // parameters of its own, and the secret key stays out of logged URLs.
    // An error answer has `success: false` or no JSON: both fail the check.
    // react-doctor-disable-next-line react-doctor/no-fetch-response-used-without-status-check
    const res = await fetch("https://www.google.com/recaptcha/api/siteverify", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        secret: secretKey,
        response: token,
        remoteip: userIp,
      }),
      signal: AbortSignal.timeout(CAPTCHA_VERIFY_TIMEOUT_MS),
    });

    const data: { score?: number; success: boolean } = await res.json();

    return {
      success: data.success,
      score: data.score ?? 0,
    };
  }

  return {
    success: false,
    score: 0,
  };
};

export const captchaMiddleware = () => {
  return async (c: Context, next: Next) => {
    const token = c.req.header("x-vitnode-captcha-token");
    const captchaConfig = c.get("core").captcha;
    if (!captchaConfig) {
      await next();

      return;
    }

    if (!token) {
      throw new HTTPException(400, {
        message: "Captcha token is required",
      });
    }

    // Fails closed: a timeout, a network error or an unparseable answer from
    // the provider is a failed verification, never a pass.
    const res = await getResFromReCaptcha({
      token,
      userIp: c.get("ipAddress"),
      captchaConfig,
    }).catch(async (error: unknown): Promise<CaptchaVerification> => {
      await c
        .get("log")
        .error(
          `[captcha] The provider gave no usable answer: ${describeError(error)}`,
        )
        .catch(() => undefined);

      return { success: false, score: 0 };
    });

    if (!res.success || res.score < 0.5) {
      throw new HTTPException(400, {
        message: "Captcha validation failed",
      });
    }

    await next();
  };
};
