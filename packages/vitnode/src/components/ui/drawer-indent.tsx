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

    page.style.setProperty(
      "--page-indent-bottom",
      `${window.scrollY + window.innerHeight}px`,
    );
    page.style.setProperty("--page-indent-top", `${window.scrollY}px`);
  }, [active]);

  return useRender({
    props: {
      ...props,
      children: (
        <>
          {/* Also covers the part of a scrolled page that the shift brings
              into view above it. */}
          <span
            aria-hidden="true"
            className="ease-fluid pointer-events-none absolute inset-x-0 top-[var(--page-indent-top,0px)] z-40 h-3 bg-[radial-gradient(circle_at_100%_100%,transparent_12px,black_12.5px),radial-gradient(circle_at_0_100%,transparent_12px,black_12.5px)] bg-size-[12px_12px] bg-position-[left_top,right_top] bg-no-repeat opacity-0 transition-opacity duration-(--motion-sheet-exit) group-data-active/indent:duration-(--motion-sheet-enter) before:absolute before:inset-x-0 before:bottom-full before:h-32 before:bg-black motion-safe:group-data-active/indent:opacity-100"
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
 * while it is indented; pin them to `--page-indent-bottom` /
 * `--page-indent-top` under `group-data-active/indent:` (see the mobile tab
 * bar). Skipped under reduced motion. Universal.
 */
export function DrawerIndent({ children }: { children: React.ReactNode }) {
  return (
    <DrawerPrimitive.Provider>
      <DrawerPrimitive.IndentBackground className="ease-fluid pointer-events-none fixed inset-0 bg-black opacity-0 transition-opacity duration-(--motion-sheet-exit) data-active:duration-(--motion-sheet-enter) motion-safe:data-active:opacity-100" />
      <DrawerPrimitive.Indent
        className="group/indent ease-fluid bg-background relative min-h-dvh origin-[50%_var(--page-indent-top,0px)] transition-[scale,translate] duration-(--motion-sheet-exit) data-active:duration-(--motion-sheet-enter) motion-safe:data-active:translate-y-[calc((1-var(--drawer-swipe-progress))*(env(safe-area-inset-top)+12px))] motion-safe:data-active:scale-[calc(0.94+0.06*var(--drawer-swipe-progress))] [:root:has([data-swiping])_&]:duration-0"
        render={(props, state) => (
          <IndentedPage {...props} active={state.active} />
        )}
      >
        {children}
      </DrawerPrimitive.Indent>
    </DrawerPrimitive.Provider>
  );
}
