import React from "react";

import type { UserPreviewSurface } from "./user-preview-card";
import type { UserPreviewPayload } from "./user-preview-context";

import { HoverCardContent, HoverCardViewport } from "./ui/hover-card";
import { UserPreviewSkeleton } from "./user-preview-skeleton";

export const loadUserPreviewCard = async () =>
  await import("./user-preview-card");

const UserPreviewCard = React.lazy(async () => {
  const module = await loadUserPreviewCard();

  return { default: module.UserPreviewCard };
});

export const PreviewContent = ({
  nameCode,
  surface,
}: {
  nameCode: string;
  surface: UserPreviewSurface;
}) => (
  <React.Suspense
    fallback={<UserPreviewSkeleton compact={surface === "card"} />}
  >
    <UserPreviewCard nameCode={nameCode} surface={surface} />
  </React.Suspense>
);

export const UserPreviewPopup = ({
  payload,
}: {
  payload: undefined | UserPreviewPayload;
}) => {
  const [shown, setShown] = React.useState({ isSameMember: false, payload });
  if (shown.payload !== payload) {
    setShown({
      isSameMember: shown.payload?.nameCode === payload?.nameCode,
      payload,
    });
  }

  return (
    <HoverCardContent align="start" className="w-82 p-0" side="bottom">
      <HoverCardViewport
        className={
          // An avatar and the name beside it are separate triggers. Hold the
          // old copy of the card on top until the identical new one is ready.
          shown.isSameMember
            ? "*:translate-none! *:data-ending-style:opacity-100!"
            : undefined
        }
      >
        {payload ? (
          <PreviewContent
            key={payload.nameCode}
            nameCode={payload.nameCode}
            surface="card"
          />
        ) : null}
      </HoverCardViewport>
    </HoverCardContent>
  );
};
