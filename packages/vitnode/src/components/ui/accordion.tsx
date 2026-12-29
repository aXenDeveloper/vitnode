import { Accordion as AccordionPrimitive } from "@base-ui/react/accordion";
import { CaretDownIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";

/**
 * A Base UI accordion of collapsible sections, laid out as a full-width column.
 */
function Accordion({
  className,
  ...props
}: React.ComponentProps<typeof AccordionPrimitive.Root>) {
  return (
    <AccordionPrimitive.Root
      className={cn("flex w-full flex-col", className)}
      data-slot="accordion"
      {...props}
    />
  );
}

/**
 * One section of an {@link Accordion}; every item but the last gets a bottom border.
 */
function AccordionItem({
  className,
  ...props
}: React.ComponentProps<typeof AccordionPrimitive.Item>) {
  return (
    <AccordionPrimitive.Item
      className={cn("not-last:border-b", className)}
      data-slot="accordion-item"
      {...props}
    />
  );
}

/**
 * The section's header button, with a chevron that rotates while the section is
 * open.
 */
function AccordionTrigger({
  className,
  children,
  ...props
}: React.ComponentProps<typeof AccordionPrimitive.Trigger>) {
  return (
    <AccordionPrimitive.Header className="flex">
      <AccordionPrimitive.Trigger
        className={cn(
          "group/accordion-trigger **:data-[slot=accordion-trigger-icon]:text-muted-foreground hover:bg-foreground/5 ease-fluid focus-visible:outline-ring relative flex min-w-0 flex-1 items-center justify-between gap-3 rounded-md px-2 py-3 text-start text-sm font-medium transition-[color,background-color,opacity] duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 active:opacity-70 aria-disabled:pointer-events-none aria-disabled:opacity-50 **:data-[slot=accordion-trigger-icon]:ms-auto **:data-[slot=accordion-trigger-icon]:size-4",
          className,
        )}
        data-slot="accordion-trigger"
        {...props}
      >
        {children}
        <CaretDownIcon
          aria-hidden
          className="ease-fluid pointer-events-none shrink-0 transition-transform duration-(--motion-collapse) group-aria-expanded/accordion-trigger:rotate-180 motion-reduce:transition-none"
          data-slot="accordion-trigger-icon"
        />
      </AccordionPrimitive.Trigger>
    </AccordionPrimitive.Header>
  );
}

/**
 * The section's collapsible panel, which animates its height (only its opacity
 * under reduced motion).
 */
function AccordionContent({
  className,
  children,
  ...props
}: React.ComponentProps<typeof AccordionPrimitive.Panel>) {
  return (
    <AccordionPrimitive.Panel
      className="ease-fluid h-(--accordion-panel-height) overflow-hidden text-sm transition-[height,opacity] duration-(--motion-collapse) data-ending-style:h-0 data-ending-style:opacity-0 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-[opacity]"
      data-slot="accordion-content"
      {...props}
    >
      <div
        className={cn(
          "text-muted-foreground [&_a]:hover:text-foreground px-2 pt-1 pb-3 leading-relaxed [&_a]:underline [&_a]:underline-offset-4 [&_p:not(:last-child)]:mb-4",
          className,
        )}
      >
        {children}
      </div>
    </AccordionPrimitive.Panel>
  );
}

export { Accordion, AccordionContent, AccordionItem, AccordionTrigger };
