import React from "react";

import type { UserPreviewSurface } from "./user-preview-card";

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
  <React.Suspense fallback={<UserPreviewSkeleton />}>
    <UserPreviewCard nameCode={nameCode} surface={surface} />
  </React.Suspense>
);

export const UserPreviewPopup = ({
  nameCode,
}: {
  nameCode: string | undefined;
}) => (
  <HoverCardContent
    align="start"
    className="w-72 overflow-hidden p-0 sm:w-90"
    side="bottom"
  >
    <HoverCardViewport>
      {nameCode ? (
        <PreviewContent key={nameCode} nameCode={nameCode} surface="card" />
      ) : null}
    </HoverCardViewport>
  </HoverCardContent>
);
