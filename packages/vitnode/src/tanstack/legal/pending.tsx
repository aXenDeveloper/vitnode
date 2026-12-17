import { Skeleton } from "@/components/ui/skeleton";
import { AuthCardSkeleton } from "@/views/auth/auth-card";

/** The terms outline, consent and action inside the standalone account frame. */
export const TermsAcceptPendingSkeleton = () => (
  <AuthCardSkeleton
    form={
      <>
        <div className="flex flex-col gap-2">
          <div className="flex h-8 items-center justify-between">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 w-16" />
          </div>
          <div className="divide-y rounded-xl border">
            {["w-1/2", "w-3/4", "w-2/3"].map(width => (
              <div className="flex h-13 items-center px-4" key={width}>
                <Skeleton className={`h-4 ${width}`} />
              </div>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <div className="flex h-11 items-center gap-3">
            <Skeleton className="size-4" />
            <Skeleton className="h-4 w-3/4" />
          </div>
          <Skeleton className="h-10 w-full" />
        </div>
      </>
    }
    standalone
  />
);
