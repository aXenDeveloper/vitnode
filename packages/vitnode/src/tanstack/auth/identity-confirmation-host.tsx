import { useQueryClient } from "@tanstack/react-query";
import React from "react";

import type {
  DialogContent,
  DialogSurface,
} from "@/components/ui/dialog-surface";
import type { IdentityConfirmationContent } from "@/views/auth/identity-confirmation/identity-confirmation-content";

import {
  type IdentityConfirmationOutcome,
  type IdentityConfirmationRequest,
  registerIdentityConfirmationHost,
} from "@/lib/fetcher/identity-confirmation";

import { useLocale } from "../i18n/locale";
import { GLOBAL_NAMESPACE, intlQueryOptions } from "../i18n/query";
import { RouteMessages } from "../i18n/route-messages";

const NAMESPACES = [GLOBAL_NAMESPACE, "core.auth.confirm_identity"];

interface Prompt extends IdentityConfirmationRequest {
  Content: typeof IdentityConfirmationContent;
  DialogContent: typeof DialogContent;
  DialogSurface: typeof DialogSurface;
  /** Distinguishes two prompts, so the second one starts empty. */
  id: number;
}

/**
 * Shows the "Confirm it's you" dialog whenever a browser request needs it (see
 * `withIdentityConfirmation`), on top of whatever dialog sent the request.
 * `VitNodeRootProviders` mounts it once.
 */
export const IdentityConfirmationHost = () => {
  const locale = useLocale();
  const queryClient = useQueryClient();
  const [prompt, setPrompt] = React.useState<null | Prompt>(null);
  const [isOpen, setIsOpen] = React.useState(false);
  const settleRef = React.useRef<
    ((outcome: IdentityConfirmationOutcome) => void) | null
  >(null);
  const returnFocusRef = React.useRef<Element | null>(null);

  const close = React.useCallback((outcome: IdentityConfirmationOutcome) => {
    const settle = settleRef.current;
    if (!settle) return;
    settleRef.current = null;
    setIsOpen(false);
    settle(outcome);

    // The dialog has no trigger to return focus to: it goes back to the button
    // that sent the request, before the dialog around that button can close.
    const target = returnFocusRef.current;
    returnFocusRef.current = null;
    requestAnimationFrame(() => {
      if (target instanceof HTMLElement && target.isConnected) {
        target.focus({ preventScroll: true });
      }
    });
  }, []);

  React.useEffect(() => {
    let active = true;
    const unregister = registerIdentityConfirmationHost(async request => {
      // Prepare the surface, controls and labels together before opening. A
      // failed download rejects here instead of breaking the page.
      const [{ IdentityConfirmationContent: Content }, surface] =
        await Promise.all([
          import("@/views/auth/identity-confirmation/identity-confirmation-content"),
          import("@/components/ui/dialog-surface"),
          queryClient.query({
            ...intlQueryOptions({ locale, namespaces: NAMESPACES }),
            staleTime: "static",
          }),
        ]);

      if (!active) return "unavailable";

      return await new Promise<IdentityConfirmationOutcome>(resolve => {
        settleRef.current = resolve;
        returnFocusRef.current = document.activeElement;
        setPrompt(current => ({
          ...request,
          Content,
          DialogContent: surface.DialogContent,
          DialogSurface: surface.DialogSurface,
          id: (current?.id ?? 0) + 1,
        }));
        setIsOpen(true);
      });
    });

    return () => {
      active = false;
      unregister();
      close("unavailable");
    };
  }, [close, locale, queryClient]);

  React.useEffect(() => {
    if (!isOpen) return;

    // Caught before any dialog sees it: the one underneath is not a parent in
    // React's tree, so it would take the same Escape and close too.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      close("cancelled");
    };
    window.addEventListener("keydown", onKeyDown, true);

    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [close, isOpen]);

  if (!prompt) return null;

  return (
    <prompt.DialogSurface
      onOpenChange={open => {
        if (!open) close("cancelled");
      }}
      open={isOpen}
    >
      <prompt.DialogContent finalFocus={false} framed>
        <RouteMessages namespaces={NAMESPACES}>
          <prompt.Content
            key={prompt.id}
            methods={prompt.methods}
            onConfirmed={() => {
              close("confirmed");
            }}
            session={prompt.session}
          />
        </RouteMessages>
      </prompt.DialogContent>
    </prompt.DialogSurface>
  );
};
