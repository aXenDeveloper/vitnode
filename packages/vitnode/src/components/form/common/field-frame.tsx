import type { ItemAutoFormComponentProps } from "../auto-form";

import { FormMessage } from "../../ui/form";
import { AutoFormDesc } from "./desc";
import { AutoFormLabel } from "./label";

/** The label row above a field's control, and the help text and error below it. */
export const AutoFormFieldFrame = ({
  children,
  description,
  isOptional,
  label,
  labelClassName,
  labelRight,
  tip,
}: Pick<
  ItemAutoFormComponentProps,
  "children" | "description" | "label" | "labelRight" | "tip"
> & {
  isOptional?: boolean;
  labelClassName?: string;
}) => (
  <>
    {!!label && (
      <AutoFormLabel
        className={labelClassName}
        isOptional={isOptional}
        labelRight={labelRight}
        tip={tip}
      >
        {label}
      </AutoFormLabel>
    )}
    {children}
    {!!description && <AutoFormDesc>{description}</AutoFormDesc>}
    <FormMessage />
  </>
);
