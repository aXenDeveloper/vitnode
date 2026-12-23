import { MAIN_CONTENT_ID, SkipToContent } from "@/components/skip-to-content";
import { DrawerIndent } from "@/components/ui/drawer-indent";

/**
 * The public site's page frame: `listeners`, then `header`, then `breadcrumb`,
 * then the page inside `<main>`. With `sidebar`, the sidebar runs the full
 * height on the start side and the header, breadcrumb and page share the
 * column beside it. Each slot is optional and renders
 * nothing when unset. The frame sits in a `DrawerIndent`, so a bottom drawer
 * opened with `indent` shrinks the page behind it. Universal.
 *
 * @example
 * ```tsx
 * import { Outlet } from "@tanstack/react-router";
 * import { MainBreadcrumb } from "@vitnode/core/tanstack/breadcrumb";
 * import { MainHeader, ThemeLayoutContent } from "@vitnode/core/tanstack/layout";
 *
 * const MainLayout = () => (
 *   <ThemeLayoutContent breadcrumb={<MainBreadcrumb />} header={<MainHeader />}>
 *     <Outlet />
 *   </ThemeLayoutContent>
 * );
 * ```
 */
export const ThemeLayoutContent = ({
  breadcrumb,
  children,
  header,
  listeners,
  region,
  sidebar,
}: {
  /** Rendered between the header and `<main>`, or nothing. */
  breadcrumb?: React.ReactNode;
  children: React.ReactNode;
  /** The site header. A slot, because its contents are framework-bound. */
  header?: React.ReactNode;
  /** Invisible components rendered before the header, e.g. event listeners. */
  listeners?: React.ReactNode;
  /** Attributes that make `<main>` the part that moves between pages. */
  region?: { "data-page-region"?: string };
  /**
   * A column beside the header, breadcrumb and page, e.g. an `<aside>` with
   * the site's menus. Size, stick and hide it yourself (`sticky top-0 h-svh w-64
   * max-md:hidden`).
   */
  sidebar?: React.ReactNode;
}) => {
  const page = (
    <>
      {breadcrumb}
      <main
        className="outline-none"
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        {...region}
      >
        {children}
      </main>
    </>
  );

  return (
    <DrawerIndent>
      <SkipToContent />
      {listeners}
      {sidebar === undefined ? (
        <>
          {header}
          {page}
        </>
      ) : (
        <div className="flex items-start">
          {sidebar}
          <div className="flex min-w-0 flex-1 flex-col">
            {header}
            {page}
          </div>
        </div>
      )}
    </DrawerIndent>
  );
};
