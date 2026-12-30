import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { useRender } from "@base-ui/react/use-render";
import React from "react";

const IndentedPage = ({
  active,
  children,
  ref,
  ...props
}: React.ComponentProps<"div"> & { active: boolean }) => {
  const pageRef = React.useRef<HTMLDivElement>(null);

  React.useLayoutEffect(() => {
    const page = pageRef.current;
    if (!active || !page) return;

    // Read before writing: a read after a write restyles the page mid-tap.
    const top = window.scrollY;
    const bottom = top + window.innerHeight;
    page.style.transformOrigin = `50% ${top}px`;
    // Not on `page`: custom properties inherit, so setting them there restyles
    // every element on the page before the drawer can move.
    for (const element of page.querySelectorAll<HTMLElement>(
      "[data-page-indent]",
    )) {
      element.style.setProperty("--page-indent-bottom", `${bottom}px`);
      element.style.setProperty("--page-indent-top", `${top}px`);
    }
  }, [active]);

  return useRender({
    props: {
      ...props,
      children: (
        <>
          <span
            aria-hidden="true"
            className="ease-fluid pointer-events-none absolute inset-x-0 top-[var(--page-indent-top,0px)] z-40 h-3 bg-[radial-gradient(circle_at_100%_100%,transparent_12px,black_12.5px),radial-gradient(circle_at_0_100%,transparent_12px,black_12.5px)] bg-size-[12px_12px] bg-position-[left_top,right_top] bg-no-repeat opacity-0 transition-opacity duration-(--motion-sheet-exit) group-data-active/indent:duration-(--motion-sheet-enter) motion-safe:group-data-active/indent:opacity-100"
            data-page-indent
          />
          {children}
        </>
      ),
    },
    ref: ref ? [ref, pageRef] : pageRef,
  });
};

/**
 * Wraps the page so bottom drawers (and any drawer with `indent`) shrink it behind
 * them: the page scales down around the visible screen, gets rounded top
 * corners over a black backdrop and grows back as the drawer is swiped away.
 * Fixed elements inside the page are positioned against the scaled page
 * while it is indented; give them `data-page-indent` and pin them to
 * `--page-indent-bottom` / `--page-indent-top`, which are set only on elements
 * with that attribute, under `group-data-active/indent:` (see the mobile tab
 * bar). Skipped under reduced motion. Universal.
 */
export function DrawerIndent({ children }: { children: React.ReactNode }) {
  return (
    <DrawerPrimitive.Provider>
      <DrawerPrimitive.IndentBackground className="ease-fluid pointer-events-none fixed inset-0 bg-black opacity-0 transition-opacity duration-(--motion-sheet-exit) data-active:duration-(--motion-sheet-enter) motion-safe:data-active:opacity-100" />
      {/* The duration drops to 0 while a swipe has progress, so the page tracks the
          finger. Don't detect the swipe with `:has()` on the root: every DOM
          change would then restyle the whole page. */}
      <DrawerPrimitive.Indent
        className="group/indent ease-fluid bg-background relative min-h-dvh origin-top transition-[scale,translate] duration-(--motion-sheet-exit) data-active:duration-[calc(clamp(0,1-var(--drawer-swipe-progress)*1000,1)*var(--motion-sheet-enter))] motion-safe:data-active:translate-y-[calc((1-var(--drawer-swipe-progress))*(env(safe-area-inset-top)+12px))] motion-safe:data-active:scale-[calc(0.94+0.06*var(--drawer-swipe-progress))]"
        render={(props, state) => (
          <IndentedPage {...props} active={state.active} />
        )}
      >
        {children}
      </DrawerPrimitive.Indent>
    </DrawerPrimitive.Provider>
  );
}
