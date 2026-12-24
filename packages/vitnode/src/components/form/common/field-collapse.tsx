import { Collapsible, CollapsibleContent } from "../../ui/collapsible";

const SPACING = {
  form: { offset: "-mt-8", padding: "pt-8" },
  tab: { offset: "-mt-6", padding: "pt-6" },
} as const;

/**
 * Opens and closes a conditional `AutoForm` field (one with `hidden`) with a
 * folding transition. It cancels the parent's flex gap and carries it inside the
 * panel, so nothing jumps when the panel finishes closing. `spacing` matches the
 * parent: `form` for the form's `gap-8`, `tab` for a tab panel's `gap-6`.
 */
export const AutoFormFieldCollapse = ({
  children,
  open,
  spacing,
}: {
  children: React.ReactNode;
  open: boolean;
  spacing: keyof typeof SPACING;
}) => (
  <Collapsible className={SPACING[spacing].offset} open={open}>
    <CollapsibleContent className="ease-fluid -mx-1 grid grid-rows-[1fr] overflow-hidden px-1 transition-[grid-template-rows,opacity] duration-200 data-ending-style:grid-rows-[0fr] data-ending-style:opacity-0 data-ending-style:duration-150 data-starting-style:grid-rows-[0fr] data-starting-style:opacity-0 motion-reduce:transition-none">
      <div className="min-h-0 overflow-hidden">
        <div className={SPACING[spacing].padding}>{children}</div>
      </div>
    </CollapsibleContent>
  </Collapsible>
);
