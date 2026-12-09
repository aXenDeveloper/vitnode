import { Frame, FrameHeader, FramePanel } from "@/components/ui/frame";
import { Skeleton } from "@/components/ui/skeleton";

const ROW_IDS = Array.from({ length: 2 }, (_, i) => `s-passkey-${i}`);

export const PasskeysListSkeleton = () => (
  <Frame aria-hidden="true">
    <FrameHeader>
      <Skeleton className="h-5 w-28" />
      <Skeleton className="h-5 w-full max-w-md" />
    </FrameHeader>
    <FramePanel className="divide-y">
      {ROW_IDS.map(id => (
        <div className="flex items-start gap-3 px-4 py-3" key={id}>
          <Skeleton className="size-10 shrink-0 rounded-lg" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-5 w-40 max-w-full" />
            <Skeleton className="h-5 w-56 max-w-full" />
          </div>
        </div>
      ))}
    </FramePanel>
  </Frame>
);
