import { CheckIcon, LockIcon, XIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";
import type { Input } from "@/components/ui/input";

import { AutoFormLabel } from "@/components/form/common/label";
import { useTypedBeforeHydration } from "@/components/form/common/typed-before-hydration";
import { FormControl, FormMessage } from "@/components/ui/form";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export const PasswordInput = ({
  label,
  labelRight,
  description: _description,
  itemParams: _itemParams,
  field,
  otherProps: { isOptional, maxLength, minLength, pattern },
  tip,
  ...props
}: ItemAutoFormComponentProps &
  Omit<React.ComponentProps<typeof Input>, "type">) => {
  const t = useTranslations("core.auth.sign_up");
  const [openTooltip, setOpenTooltip] = React.useState(false);
  const typedRef = useTypedBeforeHydration(field);
  const value: string = field.value ?? "";
  const regexArray = [
    {
      regex: /^.{8,}$/.test(value),
      id: "min_length" as const,
    },
    {
      regex: /[A-Z]/.test(value),
      id: "uppercase" as const,
    },
    {
      regex: /\d/.test(value),
      id: "number" as const,
    },
    {
      regex: /\W|_/.test(value),
      id: "special_char" as const,
    },
  ];

  return (
    <>
      <AutoFormLabel isOptional={isOptional} labelRight={labelRight} tip={tip}>
        {label}
      </AutoFormLabel>

      <TooltipProvider delay={0}>
        <Tooltip open={openTooltip}>
          <InputGroup>
            <FormControl>
              <TooltipTrigger
                render={
                  <InputGroupInput
                    autoComplete="new-password"
                    type="password"
                    {...field}
                    maxLength={maxLength ?? props.maxLength}
                    minLength={minLength ?? props.minLength}
                    onBlur={e => {
                      setOpenTooltip(false);
                      field.onBlur();
                      props.onBlur?.(e);
                    }}
                    onChange={e => {
                      setOpenTooltip(true);
                      field.onChange(e);
                      props.onChange?.(e);
                    }}
                    pattern={pattern ?? props.pattern}
                    ref={typedRef}
                    value={field.value ?? ""}
                    {...props}
                  />
                }
              />
            </FormControl>
            <InputGroupAddon>
              <LockIcon aria-hidden weight="duotone" />
            </InputGroupAddon>
          </InputGroup>
          <TooltipContent
            className="flex flex-col gap-2 text-sm"
            sideOffset={8}
          >
            <span className="font-semibold">
              {t("password.requirements.label")}
            </span>
            <ul className="flex flex-col gap-1">
              {regexArray.map(({ regex, id }) => (
                <li className="flex items-center gap-1" key={id}>
                  {regex ? (
                    <CheckIcon
                      aria-hidden="true"
                      className="size-4"
                      weight="duotone"
                    />
                  ) : (
                    <XIcon
                      aria-hidden="true"
                      className="size-4"
                      weight="duotone"
                    />
                  )}
                  <span className="sr-only">
                    {t(
                      regex
                        ? "password.requirements.met"
                        : "password.requirements.unmet",
                    )}
                  </span>

                  {t(`password.requirements.${id}`)}
                </li>
              ))}
            </ul>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>

      <FormMessage />
    </>
  );
};
