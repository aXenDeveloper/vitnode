import { WarningIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { Card, CardFooter, CardPanel } from "@/components/ui/card";
import { modalActionsClassName } from "@/components/ui/modal-scrim";
import { Skeleton } from "@/components/ui/skeleton";
import { AuthDialogHeader } from "@/views/auth/auth-dialog-header";

/** The member record and editor scroll together above the live outcome. */
export const WarnDialogFrame = ({
  children,
  description,
  footer,
  member,
  title,
  pending = false,
}: {
  children: React.ReactNode;
  description: React.ReactNode;
  footer: React.ReactNode;
  member: React.ReactNode;
  pending?: boolean;
  title: React.ReactNode;
}) => (
  <Card aria-busy={pending} className="min-h-0 flex-1" variant="secondary">
    <CardPanel className="min-h-40 overflow-y-auto overscroll-contain">
      <div className="p-4 sm:p-7">
        <AuthDialogHeader
          description={description}
          icon={WarningIcon}
          title={title}
        />
      </div>
      <div className="grid flex-1 md:grid-cols-[17rem_minmax(0,1fr)]">
        {member}
        <div className="flex min-w-0 flex-col gap-5 p-4 sm:p-6">{children}</div>
      </div>
    </CardPanel>
    <CardFooter className="shrink-0 flex-col flex-nowrap items-stretch gap-4 py-3 text-sm leading-relaxed sm:flex-row sm:items-center sm:justify-between">
      {footer}
    </CardFooter>
  </Card>
);

const FieldSkeleton = ({
  className,
  description = false,
}: {
  className: string;
  description?: boolean;
}) => (
  <div className="flex flex-col gap-3">
    <Skeleton className="h-5 w-24" />
    <Skeleton className={cn("w-full", className)} />
    {description ? <Skeleton className="h-5 w-3/4" /> : null}
  </div>
);

/** Used for both the lazy editor bundle and its initial preview request. */
export const WarnDialogSkeleton = ({ withAlert }: { withAlert: boolean }) => {
  const t = useTranslations("core.moderation.warn");

  return (
    <WarnDialogFrame
      description={t("desc")}
      footer={
        <>
          <div className="flex flex-col gap-1">
            <Skeleton className="bg-muted-foreground/15 h-5 w-24" />
            <Skeleton className="bg-muted-foreground/15 h-4 w-32" />
          </div>
          <div className={modalActionsClassName}>
            <Skeleton className="bg-muted-foreground/15 h-9 w-20" />
            <Skeleton className="bg-muted-foreground/15 h-9 w-36" />
          </div>
        </>
      }
      member={
        <div className="bg-muted/50 flex flex-col gap-6 border-b p-6 md:border-e md:border-b-0">
          <div className="flex items-center gap-3">
            <Skeleton className="size-12 rounded-full" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-3 w-16" />
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-5 w-36" />
          </div>
          <Skeleton className="h-12 w-full" />
        </div>
      }
      pending
      title={t("title_loading")}
    >
      {withAlert ? <Skeleton className="h-24 w-full" /> : null}
      <FieldSkeleton className="h-15" />
      <div className="grid gap-4 sm:grid-cols-2">
        <FieldSkeleton className="h-9" />
        <FieldSkeleton className="h-9" />
      </div>
      <FieldSkeleton className="h-16.5" description />
      <FieldSkeleton className="h-11" description />
    </WarnDialogFrame>
  );
};
