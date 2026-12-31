import React from "react";

import type { SignInFormValues } from "./form/schema";

/**
 * Fills in the email and password of the sign-in form rendered inside it, for
 * a public demo with a shared account. Visitors can still change both. The
 * values reach the browser, so pass only an account anyone may use. Doesn't
 * affect the AdminCP sign-in when it wraps only the public layout.
 *
 * @example
 * ```tsx
 * <SignInPrefill value={{ email: "demo@example.com", password: "demo" }}>
 *   <Outlet />
 * </SignInPrefill>
 * ```
 */
export const SignInPrefill = React.createContext<
  Partial<SignInFormValues> | undefined
>(undefined);
