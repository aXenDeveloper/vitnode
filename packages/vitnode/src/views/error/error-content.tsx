import {
  ClockIcon,
  FileWarningIcon,
  GitMergeIcon,
  LockKeyholeIcon,
  ServerCrashIcon,
} from "lucide-react";

import { Pet } from "@/components/pet/pet";
import { Frame, FrameFooter, FramePanel } from "@/components/ui/frame";

import { AuthCardHeading, AuthFrame } from "../auth/auth-card";

const ERROR_ICONS = {
  400: FileWarningIcon,
  403: LockKeyholeIcon,
  409: GitMergeIcon,
  429: ClockIcon,
  500: ServerCrashIcon,
};

type ErrorCode = 404 | keyof typeof ERROR_ICONS;

const ErrorMark = ({ code }: { code: ErrorCode }) => {
  if (code === 404) {
    return (
      <div
        aria-hidden
        className="text-primary flex items-center justify-center gap-1 text-6xl font-bold tracking-tight"
        data-slot="error-numerals"
        dir="ltr"
      >
        4
        <Pet className="h-20 w-17" state="oops" />4
      </div>
    );
  }

  const Icon = ERROR_ICONS[code];

  return (
    <div
      aria-hidden
      className="text-muted-foreground flex flex-col items-center gap-2 font-mono font-medium"
      data-slot="error-numerals"
    >
      <Icon className="size-10" />
      {code}
    </div>
  );
};

/** A translated error and an optional primary action, with navigation in the footer. */
export const ErrorContent = ({
  actions,
  code,
  description,
  primaryAction,
  title,
}: {
  actions?: React.ReactNode;
  code: ErrorCode;
  description?: React.ReactNode;
  primaryAction?: React.ReactNode;
  title?: React.ReactNode;
}) => (
  <AuthFrame>
    <Frame className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 ease-fluid motion-safe:duration-200">
      <FramePanel>
        <div className="flex min-w-0 flex-col gap-5 p-4 sm:p-7">
          <div className="flex flex-col items-center gap-3 wrap-anywhere">
            <ErrorMark code={code} />
            <AuthCardHeading
              description={description}
              title={
                <>
                  <span className="sr-only">{code}</span> {title}
                </>
              }
            />
          </div>
          {primaryAction}
        </div>
      </FramePanel>
      {actions ? (
        <FrameFooter className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 py-3 text-center">
          {actions}
        </FrameFooter>
      ) : null}
    </Frame>
  </AuthFrame>
);
