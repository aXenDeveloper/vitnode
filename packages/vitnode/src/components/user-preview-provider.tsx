import { PreviewCard } from "@base-ui/react/preview-card";
import { useRouter } from "@tanstack/react-router";
import React from "react";

import {
  UserPreviewHandleContext,
  type UserPreviewPayload,
} from "./user-preview-context";

// The trigger imports the popup too, so a page with profile links already
// has it available when the first link is hovered or focused.
const UserPreviewPopup = React.lazy(async () => ({
  default: (await import("./user-preview-popup")).UserPreviewPopup,
}));

/**
 * Shares one hover card between every `UserPreview` below it: each preview
 * becomes a detached trigger that hands the card its `nameCode`, so a feed
 * with hundreds of names mounts a single card, and moving the pointer from one
 * name to the next glides the card over and cross-fades to the new member
 * instead of closing and reopening it. Without a
 * provider each `UserPreview` falls back to a card of its own.
 * `VitNodeRootProviders` already renders one around the app; render another
 * inside a modal dialog or sheet so the card belongs to it and pressing the
 * card doesn't dismiss the dialog. Universal.
 *
 * @example
 * ```tsx
 * import { SheetContent } from "@vitnode/core/components/ui/sheet";
 * import { UserPreviewProvider } from "@vitnode/core/components/user-preview";
 *
 * <SheetContent>
 *   <UserPreviewProvider>{members}</UserPreviewProvider>
 * </SheetContent>;
 * ```
 */
export const UserPreviewProvider = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const router = useRouter();
  const [handle] = React.useState(() =>
    PreviewCard.createHandle<UserPreviewPayload>(),
  );

  React.useEffect(
    () =>
      router.subscribe("onBeforeNavigate", () => {
        handle.close();
      }),
    [handle, router],
  );

  return (
    <UserPreviewHandleContext value={handle}>
      {children}
      <PreviewCard.Root handle={handle}>
        {({ payload }) =>
          payload ? (
            <React.Suspense fallback={null}>
              <UserPreviewPopup nameCode={payload.nameCode} />
            </React.Suspense>
          ) : null
        }
      </PreviewCard.Root>
    </UserPreviewHandleContext>
  );
};
