import { ArrowLeftIcon } from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";

interface PageTitleH1Props {
  h1: React.ReactNode | string;
  h2?: never;
}

interface PageTitleH2Props {
  h1?: never;
  h2: React.ReactNode | string;
}

export interface PageTitleBack {
  href: string;
  label: React.ReactNode;
}

interface PageTitleBaseProps {
  back?: PageTitleBack;
  children?: React.ReactNode;
  className?: string;
  desc?: React.ReactNode;
  ref?: React.RefCallback<HTMLDivElement>;
  subtitle?: React.ReactNode;
}

export type PageTitleProps = PageTitleBaseProps &
  (PageTitleH1Props | PageTitleH2Props);

// The heading and the actions share a button-high first line, so they stay
// centered on each other at every heading size.
const headingBesideActions =
  "@md/page-title:min-h-10 @md/page-title:content-center";

/**
 * A page heading row: an `h1` (or `h2`), an optional `desc`, and action buttons
 * (`children`) on the right, level with the heading. The optional back link and
 * subtitle sit on their own lines above the row. The row measures its own
 * width, not the screen's: actions that would squeeze the title move to a line
 * below it, and stack full width when the row is narrow. Pass exactly one of
 * `h1` or `h2`.
 */
export const PageTitle = ({
  back,
  children,
  className,
  desc,
  h1,
  h2,
  ref,
  subtitle,
}: PageTitleProps) => {
  return (
    <div
      className={cn(
        "@container/page-title mb-6 flex min-h-9 w-full flex-col gap-1 text-sm",
        className,
      )}
      ref={ref}
    >
      {back ? (
        <Link
          className="text-muted-foreground hover:text-foreground ease-fluid focus-visible:outline-ring relative inline-flex w-fit max-w-full items-center gap-1.5 rounded-sm text-sm font-medium underline-offset-4 transition-colors duration-150 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3 [&_svg]:size-3.5 [&_svg]:shrink-0"
          data-page-transition="back"
          to={back.href}
        >
          <ArrowLeftIcon aria-hidden="true" className="rtl:rotate-180" />
          {back.label}
        </Link>
      ) : null}
      {!!subtitle && (
        <p className="text-muted-foreground text-sm font-medium">{subtitle}</p>
      )}
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1 self-center text-start">
          {h1 ? (
            <h1
              className={cn(
                "text-foreground text-xl font-semibold text-balance in-data-[admin-shell]:text-2xl sm:in-data-[admin-shell]:text-3xl",
                children && headingBesideActions,
              )}
            >
              {h1}
            </h1>
          ) : (
            <h2
              className={cn(
                "text-foreground text-lg font-semibold text-balance in-data-[admin-shell]:text-xl sm:in-data-[admin-shell]:text-2xl",
                children && headingBesideActions,
              )}
            >
              {h2}
            </h2>
          )}
          {!!desc && (
            <div className="text-muted-foreground leading-relaxed text-pretty">
              {desc}
            </div>
          )}
        </div>

        {children ? (
          <div className="flex w-full max-w-full flex-col flex-wrap items-center justify-center gap-2 @md/page-title:min-h-10 @md/page-title:w-auto @md/page-title:flex-row @md/page-title:justify-start [&>*]:w-full [&>*]:@max-md/page-title:h-auto [&>*]:@max-md/page-title:min-h-9 [&>*]:@max-md/page-title:whitespace-normal [&>*]:@md/page-title:w-auto">
            {children}
          </div>
        ) : null}
      </div>
    </div>
  );
};
