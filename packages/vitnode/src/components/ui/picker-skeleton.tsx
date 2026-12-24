import { Skeleton } from "./skeleton";

/** Reserves the tab strip, search, 288px grid and preview while the picker loads. */
export const PickerSkeleton = ({
  tabs,
  weights,
}: {
  tabs?: boolean;
  weights?: boolean;
}) => (
  <div aria-busy="true" className="flex flex-col gap-2 p-2">
    {tabs && <Skeleton className="h-9 rounded-lg pointer-coarse:h-11" />}
    <Skeleton className="h-9" />
    {weights && <Skeleton className="h-8 rounded-lg" />}
    <Skeleton className="h-72" />
    <div className="flex h-7 items-center">
      <Skeleton className="h-3 w-1/3" />
    </div>
  </div>
);
