import React from "react";

import {
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";

/** Shaped like the editor's body and footer, so nothing moves when it loads. */
const SettingsEditorPending = () => (
  <div aria-busy className="@container/settings-editor flex flex-col">
    <div className="grid h-[min(42rem,calc(100dvh-min(6rem,12dvh)-9.5rem))] @xl/settings-editor:grid-cols-[13rem_minmax(0,1fr)] @3xl/settings-editor:grid-cols-[16rem_minmax(0,1fr)]">
      <div className="bg-muted/50 hidden flex-col gap-2 overflow-hidden border-e p-3 @xl/settings-editor:flex dark:bg-black/15">
        <Skeleton className="h-9 w-full" />
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton className="h-9 w-full" key={index} />
        ))}
      </div>
      <div className="flex flex-col gap-4 p-6">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    </div>
    <div className="bg-muted/40 h-15 border-t" />
  </div>
);

/**
 * The dialog around a `SettingsEditorLayout`. The editor brings its own
 * sidebar, scroll and footer, edge to edge; load it with `React.lazy` and the
 * dialog shows a skeleton of the same shape until it is ready.
 */
export const SettingsEditorDialogContent = ({
  children,
  description,
  title,
}: {
  children: React.ReactNode;
  description: React.ReactNode;
  title: React.ReactNode;
}) => (
  <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-5xl">
    <DialogHeader className="border-b px-6 py-4 pe-14">
      <DialogTitle>{title}</DialogTitle>
      <DialogDescription className="truncate">{description}</DialogDescription>
    </DialogHeader>

    <React.Suspense fallback={<SettingsEditorPending />}>
      {children}
    </React.Suspense>
  </DialogContent>
);
