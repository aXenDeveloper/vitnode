import { LockIcon, TrashIcon, UserIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";
import { z } from "zod";

import {
  AutoForm,
  AutoFormSubmitButton,
  setFormFieldError,
} from "@/components/form/auto-form";
import { AutoFormInput } from "@/components/form/fields/input";
import { InputGroupAddon } from "@/components/ui/input-group";

import type { RequestAccountDeletionResult } from "./privacy-query";

export const DeleteAccountForm = ({
  hasPassword,
  onSubmit,
  userName,
}: {
  hasPassword: boolean;
  onSubmit: (values: {
    password?: string;
  }) => Promise<RequestAccountDeletionResult>;
  userName: string;
}) => {
  const t = useTranslations("core.auth.settings.privacy.delete");
  const formSchema = z.object({
    ...(hasPassword
      ? { password: z.string().min(1, t("password_required")).default("") }
      : {}),
    confirmName: z
      .string()
      .default("")
      .refine(value => value.trim() === userName, t("confirm_name_invalid")),
  });

  return (
    <AutoForm
      fields={[
        ...(hasPassword
          ? [
              {
                id: "password",
                component: props => (
                  <AutoFormInput
                    {...props}
                    autoComplete="current-password"
                    label={t("password")}
                    type="password"
                  >
                    <InputGroupAddon>
                      <LockIcon aria-hidden weight="duotone" />
                    </InputGroupAddon>
                  </AutoFormInput>
                ),
              },
            ]
          : []),
        {
          id: "confirmName",
          component: props => (
            <AutoFormInput
              {...props}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              label={
                <span>
                  {t.rich("confirm_name", {
                    name: userName,
                    b: chunks => (
                      <strong className="font-semibold wrap-break-word">
                        {chunks}
                      </strong>
                    ),
                  })}
                </span>
              }
              spellCheck={false}
            >
              <InputGroupAddon>
                <UserIcon aria-hidden weight="duotone" />
              </InputGroupAddon>
            </AutoFormInput>
          ),
        },
      ]}
      formSchema={formSchema}
      layout={rendered => (
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-4">
            {rendered.password}
            {rendered.confirmName}
          </div>
          <AutoFormSubmitButton className="w-full" variant="destructive">
            <TrashIcon aria-hidden weight="duotone" />
            {t("confirm")}
          </AutoFormSubmitButton>
        </div>
      )}
      onSubmit={async (values, form) => {
        const password =
          "password" in values && typeof values.password === "string"
            ? values.password
            : undefined;
        const result = await onSubmit({ password });
        if (!result.ok && result.error === "invalid_password") {
          setFormFieldError(form, "password", t("password_invalid"));
        }
      }}
    />
  );
};
