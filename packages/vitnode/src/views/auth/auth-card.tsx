import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import { cn } from "cn";
import { createContext, use } from "react";
import { useTranslations } from "use-intl";

import { ConfirmationFrame } from "@/components/confirmation-frame";
import { useLogo } from "@/components/logo-context";
import { CardDescription, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const StandaloneLogo = () => {
  const logo = useLogo();

  return (
    <div className="mx-auto flex h-11 max-w-full items-center justify-center [&_svg]:h-full [&_svg]:w-auto">
      {logo}
    </div>
  );
};

export const AuthFrame = ({
  children,
  className,
  standalone = false,
}: {
  children: React.ReactNode;
  className?: string;
  /** A full viewport with the wordmark when there is no site navigation. */
  standalone?: boolean;
}) => (
  <div
    className={cn(
      "mx-auto flex w-full min-w-0 max-w-120 flex-col justify-center px-3 py-5 wrap-anywhere sm:px-4 md:py-12",
      "pointer-coarse:[&_[data-slot=input-group]]:min-h-11 pointer-coarse:[&_[data-slot=input-group-control]]:min-h-11",
      standalone
        ? "min-h-svh gap-7"
        : "min-h-[calc(100svh-8rem)] md:min-h-[calc(100svh-4rem)]",
      className,
    )}
  >
    {standalone ? <StandaloneLogo /> : null}
    {children}
  </div>
);

/** Keep the same provider mark as a callback advances through shared auth steps. */
export const AuthMarkContext = createContext<React.ReactNode>(null);

/** Use the active provider logo when present, otherwise the step icon. */
export const AuthMark = ({
  children,
}: {
  children: React.ReactNode;
}): React.ReactNode => use(AuthMarkContext) ?? children;

/** Shared by the auth pages and the second-factor step. */
export const AuthCardHeading = ({
  description,
  icon: Icon,
  title,
}: {
  description: React.ReactNode;
  icon?: PhosphorIcon;
  title: React.ReactNode;
}) => (
  <div className="flex flex-col items-center gap-3 text-center">
    {Icon ? (
      <AuthMark>
        <Icon
          aria-hidden
          className="text-muted-foreground size-10"
          weight="duotone"
        />
      </AuthMark>
    ) : null}
    <div className="flex w-full flex-col gap-1">
      {/* `render` puts the text inside the heading. */}
      {/* react-doctor-disable-next-line react-doctor/heading-has-content */}
      <CardTitle className="text-2xl text-balance" render={<h1 />}>
        {title}
      </CardTitle>
      {description ? (
        <CardDescription className="text-pretty">{description}</CardDescription>
      ) : null}
    </div>
  </div>
);

const AuthCardFrame = ({
  alternatives,
  footer,
  form,
  heading,
  notice,
  separatorLabel,
}: {
  alternatives?: React.ReactNode;
  footer?: React.ReactNode;
  form?: React.ReactNode;
  heading?: React.ReactNode;
  notice?: React.ReactNode;
  separatorLabel: React.ReactNode;
}) => {
  return (
    <ConfirmationFrame footer={footer}>
      {heading}
      {notice}
      {alternatives ? (
        <div className="flex flex-col gap-3">{alternatives}</div>
      ) : null}
      {alternatives && form ? (
        <div className="text-muted-foreground before:border-border after:border-border flex items-center gap-4 text-xs before:flex-1 before:border-t after:flex-1 after:border-t">
          {separatorLabel}
        </div>
      ) : null}
      {form}
    </ConfirmationFrame>
  );
};

export const AuthCard = ({
  description,
  icon,
  title,
  ...props
}: {
  alternatives?: React.ReactNode;
  description?: React.ReactNode;
  footer?: React.ReactNode;
  form?: React.ReactNode;
  icon?: PhosphorIcon;
  notice?: React.ReactNode;
  /** Leave it out when `form` brings its own {@link AuthCardHeading}. */
  title?: React.ReactNode;
}) => {
  const t = useTranslations("core.global");

  return (
    <AuthCardFrame
      heading={
        title ? (
          <AuthCardHeading
            description={description}
            icon={icon}
            title={title}
          />
        ) : undefined
      }
      separatorLabel={t("or")}
      {...props}
    />
  );
};

export const TextLineSkeleton = ({
  className,
  wrapperClassName,
}: {
  className?: string;
  wrapperClassName?: string;
}) => (
  <div className={cn("flex h-5 items-center", wrapperClassName)}>
    <Skeleton className={cn("h-3.5", className)} />
  </div>
);

export const AuthFieldSkeleton = ({
  labelClassName = "w-20",
  withLabelRight = false,
}: {
  labelClassName?: string;
  withLabelRight?: boolean;
}) => (
  <div className="flex flex-col gap-3">
    <div className="flex h-5 items-center justify-between gap-4">
      <Skeleton className={cn("h-3.5", labelClassName)} />
      {withLabelRight ? <Skeleton className="h-3.5 w-28" /> : null}
    </div>
    <Skeleton className="h-9 w-full pointer-coarse:h-11" />
  </div>
);

export const AuthCardSkeleton = ({
  alternatives,
  form,
  label = "Loading",
  standalone,
}: {
  alternatives?: React.ReactNode;
  form?: React.ReactNode;
  label?: string;
  standalone?: boolean;
}) => (
  <div aria-busy="true" className="contents" data-slot="route-pending">
    <span className="sr-only" role="status">
      {label}
    </span>

    <AuthFrame standalone={standalone}>
      <AuthCardFrame
        alternatives={alternatives}
        footer={
          <TextLineSkeleton
            className="bg-foreground/10 w-56 max-w-full"
            wrapperClassName="justify-center"
          />
        }
        form={form}
        heading={
          <div className="flex flex-col items-center gap-3">
            <Skeleton className="size-10" />
            <div className="flex w-full flex-col items-center gap-1">
              <Skeleton className="h-8 w-28" />
              <TextLineSkeleton
                className="w-64 max-w-full"
                wrapperClassName="h-6 w-full justify-center"
              />
            </div>
          </div>
        }
        separatorLabel={<Skeleton className="block h-3 w-4" />}
      />
    </AuthFrame>
  </div>
);
