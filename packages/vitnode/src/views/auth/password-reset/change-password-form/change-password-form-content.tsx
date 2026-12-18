import type { routeMiddlewareSchema } from "@vitnode/api/modules/middleware/middleware.schema";
import type { z } from "zod";

import { KeyIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { AutoForm } from "@/components/form/auto-form";
import { StepSwap } from "@/components/step-transition";

import type { RecoveryLink } from "../recovery-link";

import { PasswordInput } from "../../sign-up/components/password-input";
import { PasswordResetSteps } from "../form/password-reset-steps";
import {
  type PasswordResetSubmit,
  usePasswordReset,
} from "../form/use-password-reset-form";
import { PasswordResetContent } from "../password-reset-content";
import {
  type ChangePasswordSubmit,
  useChangePasswordForm,
} from "./use-change-password-form";

export type { ChangePasswordSubmit };

export const ChangePasswordFormContent = ({
  captcha,
  link,
  onChanged,
  onChangePassword,
  onRequestReset,
}: {
  captcha?: z.infer<typeof routeMiddlewareSchema>["captcha"];
  link: RecoveryLink;
  onChanged: () => void;
  onChangePassword: ChangePasswordSubmit;
  onRequestReset: PasswordResetSubmit;
}) => {
  const t = useTranslations("core.auth.change_password");
  const tSignUp = useTranslations("core.auth.sign_up");
  const reset = usePasswordReset({ captcha, onRequestReset });
  const { formSchema, onSubmit } = useChangePasswordForm({
    link,
    onChanged,
    onChangePassword,
    onInvalidLink: reset.showForm,
  });

  return (
    <StepSwap step={reset.step.kind}>
      {reset.step.kind !== "idle" ? (
        <PasswordResetSteps captcha={captcha} invalidLink reset={reset} />
      ) : (
        <PasswordResetContent description={t("desc")} title={t("title")}>
          <AutoForm
            fields={[
              {
                id: "password",
                component: props => (
                  <PasswordInput label={tSignUp("password.label")} {...props} />
                ),
              },
            ]}
            formSchema={formSchema}
            onSubmit={onSubmit}
            submitButtonProps={{
              className: "w-full",
              children: (
                <>
                  <KeyIcon aria-hidden weight="duotone" />
                  {t("submit")}
                </>
              ),
            }}
          />
        </PasswordResetContent>
      )}
    </StepSwap>
  );
};
