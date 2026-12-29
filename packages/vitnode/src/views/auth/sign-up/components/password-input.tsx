import { CheckIcon, CircleIcon, LockIcon } from "@phosphor-icons/react/ssr";
import {
  isBlockedPassword,
  PASSWORD_MIN_LENGTH,
} from "@vitnode/api/lib/password-policy";
import { useTranslations } from "use-intl";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";
import type { Input } from "@/components/ui/input";

import { AutoFormLabel } from "@/components/form/common/label";
import { useTypedBeforeHydration } from "@/components/form/common/typed-before-hydration";
import { FormControl, FormMessage, useFormField } from "@/components/ui/form";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";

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
  const { formDescriptionId } = useFormField();
  const typedRef = useTypedBeforeHydration(field);
  const value: string = field.value ?? "";
  const longEnough = Array.from(value).length >= PASSWORD_MIN_LENGTH;
  const requirements = [
    {
      met: longEnough,
      id: "min_length" as const,
    },
    { met: longEnough && !isBlockedPassword(value), id: "uncommon" as const },
  ];

  return (
    <>
      <AutoFormLabel isOptional={isOptional} labelRight={labelRight} tip={tip}>
        {label}
      </AutoFormLabel>

      <InputGroup>
        <FormControl>
          <InputGroupInput
            autoComplete="new-password"
            type="password"
            {...field}
            {...props}
            maxLength={maxLength ?? props.maxLength}
            minLength={minLength ?? props.minLength}
            onBlur={event => {
              field.onBlur();
              props.onBlur?.(event);
            }}
            onChange={event => {
              field.onChange(event);
              props.onChange?.(event);
            }}
            pattern={pattern ?? props.pattern}
            ref={typedRef}
            value={value}
          />
        </FormControl>
        <InputGroupAddon>
          <LockIcon aria-hidden weight="duotone" />
        </InputGroupAddon>
      </InputGroup>
      <ul
        aria-label={t("password.requirements.label")}
        aria-live="polite"
        className="text-muted-foreground flex min-w-0 flex-col gap-1 text-sm leading-5 wrap-anywhere"
        id={formDescriptionId}
      >
        {requirements.map(({ met, id }) => (
          <li className="flex items-start gap-2" key={id}>
            {met ? (
              <CheckIcon
                aria-hidden
                className="text-success size-4 shrink-0"
              />
            ) : (
              <CircleIcon
                aria-hidden
                className="size-4 shrink-0"
                weight="duotone"
              />
            )}
            <span>
              <span className="sr-only">
                {t(
                  met
                    ? "password.requirements.met"
                    : "password.requirements.unmet",
                )}{" "}
              </span>
              {t(`password.requirements.${id}`)}
            </span>
          </li>
        ))}
      </ul>
      <FormMessage />
    </>
  );
};
