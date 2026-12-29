import { createContext, use } from "react";

/**
 * How `AutoForm` lays out each field.
 *
 * - `stacked`: label, control and description in one column.
 * - `split`: a settings row with the label, tip and description on the left
 *   and the control on the right, divided from the next row by a line. Below
 *   a 42rem wide form it falls back to one column, except switches and
 *   checkboxes, which stay beside their label.
 */
export type AutoFormFieldLayout = "split" | "stacked";

const AutoFormFieldLayoutContext =
  createContext<AutoFormFieldLayout>("stacked");

/**
 * Sets the layout fields inside it read. `AutoForm` provides it from its
 * `fieldLayout` prop and resets it to `stacked` for nested fields, so the
 * fields a switch unlocks stack inside the parent's right column.
 */
export const AutoFormFieldLayoutProvider = AutoFormFieldLayoutContext;

/** The layout of the `AutoForm` field being rendered. Read it in a custom field to switch markup. */
export const useAutoFormFieldLayout = () => use(AutoFormFieldLayoutContext);

/**
 * The split row is a grid on the field's wrapper. The label (row 1) and the
 * description (row 2) sit in the left column; every other child goes to the
 * right column and spans both rows, and the second row is `1fr`, so a tall
 * control never pushes the description away from its label. Errors and
 * nested fields follow in the right column. Built-in fields mark their parts
 * with `data-slot`: `field-label`, `auto-form-label-row` and
 * `auto-form-multi-lang-label` (row 1), `auto-form-desc` (row 2),
 * `auto-form-inline-control` (a switch or checkbox, which stays beside its
 * label on narrow screens) and `auto-form-nested-fields`. Items are spaced with margins,
 * not a row gap, so a closed nested panel adds no space. Container queries
 * read the form's width (`@container/auto-form`), so a split form in a
 * narrow dialog stacks too.
 */
export const AUTO_FORM_SPLIT_FIELD_CLASS_NAME = [
  "grid grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_1fr] gap-x-6 gap-y-0 border-t pt-6",
  // Narrow: everything below the label, full width...
  "*:col-span-full *:mt-2",
  // ...except the label and description, in the first column...
  "*:data-[slot=field-label]:col-1 *:data-[slot=field-label]:row-1 *:data-[slot=field-label]:mt-0",
  "*:data-[slot=auto-form-label-row]:col-1 *:data-[slot=auto-form-label-row]:row-1 *:data-[slot=auto-form-label-row]:mt-0",
  "*:data-[slot=auto-form-multi-lang-label]:col-1 *:data-[slot=auto-form-multi-lang-label]:row-1 *:data-[slot=auto-form-multi-lang-label]:mt-0",
  "*:data-[slot=auto-form-desc]:col-1 *:data-[slot=auto-form-desc]:row-2 *:data-[slot=auto-form-desc]:mt-1",
  // ...and a switch or checkbox, which stays at the end of the label row.
  "*:data-[slot=auto-form-inline-control]:col-2 *:data-[slot=auto-form-inline-control]:row-span-2 *:data-[slot=auto-form-inline-control]:mt-0 *:data-[slot=auto-form-inline-control]:self-center",
  "*:data-[slot=auto-form-nested-fields]:mt-0",
  // Wide: two columns, controls on the right.
  "@2xl/auto-form:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] @2xl/auto-form:gap-x-10",
  "@2xl/auto-form:*:col-2 @2xl/auto-form:*:row-span-2 @2xl/auto-form:*:mt-0",
  "@2xl/auto-form:*:data-[slot=auto-form-inline-control]:self-start",
  "@2xl/auto-form:*:data-[slot=field-error]:row-span-1 @2xl/auto-form:*:data-[slot=field-error]:mt-1.5",
  "@2xl/auto-form:*:data-[slot=auto-form-nested-fields]:row-span-1",
].join(" ");
