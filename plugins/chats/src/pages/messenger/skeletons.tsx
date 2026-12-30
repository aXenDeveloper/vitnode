import { Card, CardPanel } from "@vitnode/core/components/ui/card";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";

/** The messenger's size: the screen without the site header and the phone's bottom bar. */
export const MESSENGER_FRAME =
  "container mx-auto flex h-[calc(100dvh-var(--chats-top,3.5rem)-var(--mobile-nav-offset,0px))] min-h-80 flex-col p-0 md:p-4";
export const MESSENGER_CARD =
  "min-h-0 flex-1 max-md:rounded-none max-md:p-0 max-md:ring-0";
export const LIST_PANE =
  "flex min-h-0 w-full flex-col md:w-80 md:shrink-0 md:border-e lg:w-88";

const Bubbles = () => (
  <div aria-hidden="true" className="flex min-h-0 flex-1 flex-col">
    <div className="flex h-14 shrink-0 items-center gap-3 border-b px-4">
      <Skeleton className="size-8 rounded-full" />
      <Skeleton className="h-4 w-36" />
    </div>
    <div className="flex min-h-0 flex-1 flex-col justify-end gap-3 overflow-hidden p-4">
      {["w-2/5", "ms-auto w-1/2", "w-1/3", "ms-auto w-2/5"].map(width => (
        <Skeleton className={`h-10 rounded-2xl ${width}`} key={width} />
      ))}
      <Skeleton className="mt-2 h-11 w-full" />
    </div>
  </div>
);

/** One pane while its route loads. */
export const ConversationPendingSkeleton = () => (
  <div aria-busy="true" className="flex min-h-0 flex-1">
    <Bubbles />
  </div>
);

export const PanePendingSkeleton = () => (
  <div
    aria-busy="true"
    className="flex min-h-0 flex-1 items-center justify-center p-6"
  >
    <Skeleton className="h-28 w-full max-w-sm" />
  </div>
);

export const SettingsPendingSkeleton = () => (
  <div
    aria-busy="true"
    className="flex min-h-0 flex-1 flex-col gap-6 overflow-hidden p-4 md:p-6"
  >
    <Skeleton className="h-8 w-48" />
    <Skeleton className="h-64 w-full" />
    <Skeleton className="h-48 w-full" />
  </div>
);

/** Both panes, before anything of the messenger is known. */
export const MessengerPendingSkeleton = () => (
  <div aria-busy="true" className={MESSENGER_FRAME}>
    <Card className={MESSENGER_CARD} variant="secondary">
      <CardPanel className="min-h-0 flex-row max-md:rounded-none max-md:ring-0 [&>*:not(:last-child)]:border-b-0">
        <div className={LIST_PANE}>
          <div className="flex h-14 shrink-0 items-center border-b px-4">
            <Skeleton className="h-5 w-24" />
          </div>
          <div className="flex flex-col gap-4 p-3">
            <Skeleton className="h-9 w-full" />
            {Array.from({ length: 6 }, (_, index) => (
              <div className="flex items-center gap-3" key={index}>
                <Skeleton className="size-10 rounded-full" />
                <div className="flex flex-1 flex-col gap-2">
                  <Skeleton className="h-3.5 w-2/5" />
                  <Skeleton className="h-3 w-4/5" />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="hidden min-w-0 flex-1 md:flex">
          <Bubbles />
        </div>
      </CardPanel>
    </Card>
  </div>
);
