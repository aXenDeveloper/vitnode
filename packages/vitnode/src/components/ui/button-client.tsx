import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { type ButtonProps, buttonVariants } from "./button";
import { Spinner } from "./spinner";
import { TooltipWithContent } from "./tooltip";

export function ClientButton({
  className,
  variant,
  size,
  isLoading,
  disabledTooltip,
  focusableWhenDisabled,
  "aria-describedby": ariaDescribedBy,
  children,
  ...props
}: ButtonProps) {
  const t = useTranslations("core.global");
  const disabledReasonId = React.useId();
  const hasDisabledTooltip =
    !isLoading &&
    Boolean(props.disabled) &&
    disabledTooltip !== undefined &&
    disabledTooltip !== null;

  const button = (
    <ButtonPrimitive
      {...props}
      aria-busy={isLoading === true || undefined}
      aria-describedby={
        hasDisabledTooltip
          ? [ariaDescribedBy, disabledReasonId].filter(Boolean).join(" ")
          : ariaDescribedBy
      }
      aria-label={isLoading ? t("loading") : props["aria-label"]}
      className={buttonVariants({ variant, size, className })}
      data-slot="button"
      disabled={isLoading === true || props.disabled}
      focusableWhenDisabled={
        isLoading === true || hasDisabledTooltip || focusableWhenDisabled
      }
    >
      {isLoading === undefined ? (
        children
      ) : (
        <div className="relative flex items-center justify-center gap-[inherit]">
          <div
            className={cn(
              "ease-fluid flex items-center justify-center gap-[inherit] transition-[opacity,scale] duration-(--motion-swap) motion-reduce:transition-opacity",
              // Both layers wait together. A fast request leaves the label in place.
              isLoading
                ? "opacity-0 delay-(--motion-feedback-delay) motion-safe:scale-95 starting:opacity-100 motion-safe:starting:scale-100"
                : "opacity-100",
            )}
          >
            {children}
          </div>

          {isLoading ? (
            <div className="ease-fluid absolute inset-0 flex items-center justify-center transition-[opacity,scale] delay-(--motion-feedback-delay) duration-(--motion-swap) motion-reduce:transition-opacity starting:opacity-0 motion-safe:starting:scale-90">
              <Spinner aria-hidden="true" />
            </div>
          ) : null}
        </div>
      )}

      {hasDisabledTooltip ? (
        <span hidden id={disabledReasonId}>
          {disabledTooltip}
        </span>
      ) : null}
    </ButtonPrimitive>
  );

  if (!hasDisabledTooltip) return button;

  return (
    <TooltipWithContent text={disabledTooltip}>{button}</TooltipWithContent>
  );
}
