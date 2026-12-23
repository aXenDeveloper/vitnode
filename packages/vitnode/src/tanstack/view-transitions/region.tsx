import { useMatch } from "@tanstack/react-router";

/**
 * Marks the element that moves between the pages of a layout. Everything
 * around it - the header, a sidebar, a tab bar - stays still. The innermost
 * region shared by both pages is the one that moves. Spread the result on an
 * element that wraps the layout's children.
 *
 * @example
 * ```tsx
 * const Layout = ({ children }: { children: React.ReactNode }) => {
 *   const region = usePageRegion();
 *
 *   return (
 *     <>
 *       <SectionTabs />
 *       <div {...region}>{children}</div>
 *     </>
 *   );
 * };
 * ```
 */
export const usePageRegion = (): { "data-page-region"?: string } => ({
  "data-page-region": useMatch({
    select: match => match.routeId,
    strict: false,
  }),
});

/** A `<div>` that moves between a layout's pages. See `usePageRegion`. */
export const PageRegion = (props: React.ComponentProps<"div">) => (
  <div {...usePageRegion()} {...props} />
);
