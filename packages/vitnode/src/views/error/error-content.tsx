import { Oops } from "@/components/pet/parts";
import { PetSvg } from "@/components/pet/pet-svg";
import {
  Frame,
  FrameDescription,
  FrameFooter,
  FramePanel,
  FrameTitle,
} from "@/components/ui/frame";
import { ClockIcon } from "@/icons/clock";
import { FileXIcon } from "@/icons/file-x";
import { GitMergeIcon } from "@/icons/git-merge";
import { HardDriveIcon } from "@/icons/hard-drive";
import { LockKeyIcon } from "@/icons/lock-key";

import { AuthFrame } from "../auth/auth-card";

const ERROR_ICONS = {
  400: FileXIcon,
  403: LockKeyIcon,
  409: GitMergeIcon,
  429: ClockIcon,
  500: HardDriveIcon,
};

type ErrorCode = 404 | keyof typeof ERROR_ICONS;

const ErrorMark = ({ code }: { code: ErrorCode }) => {
  if (code === 404) {
    return (
      <div
        aria-hidden
        className="text-primary flex items-center justify-center gap-1 text-8xl font-bold tracking-tight @lg:gap-2 @lg:text-9xl"
        data-slot="error-numerals"
        dir="ltr"
      >
        4
        <PetSvg className="h-28 w-24 @lg:h-40 @lg:w-35" state="oops">
          <Oops />
        </PetSvg>
        4
      </div>
    );
  }

  const Icon = ERROR_ICONS[code];

  return (
    <div
      aria-hidden
      className="text-muted-foreground flex flex-col items-center gap-2 font-mono text-3xl font-medium @lg:text-4xl"
      data-slot="error-numerals"
    >
      <Icon className="size-16 @lg:size-24" />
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
  <AuthFrame className="max-w-2xl">
    <Frame className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 ease-fluid @container motion-safe:duration-200">
      <FramePanel>
        <div className="flex min-w-0 flex-col items-center gap-5 px-4 py-8 text-center wrap-anywhere @lg:gap-7 @lg:p-12">
          <ErrorMark code={code} />
          <div className="flex flex-col gap-2">
            {/* `render` puts the text inside the heading. */}
            {/* react-doctor-disable-next-line react-doctor/heading-has-content */}
            <FrameTitle className="text-3xl @lg:text-4xl" render={<h1 />}>
              <span className="sr-only">{code}</span> {title}
            </FrameTitle>
            {description ? (
              <FrameDescription className="text-base leading-relaxed text-balance @lg:text-lg">
                {description}
              </FrameDescription>
            ) : null}
          </div>
          {primaryAction}
        </div>
      </FramePanel>
      {actions ? (
        <FrameFooter className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 py-3 text-center @lg:gap-x-6 @lg:py-4">
          {actions}
        </FrameFooter>
      ) : null}
    </Frame>
  </AuthFrame>
);
