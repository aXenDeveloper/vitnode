import type { routeMiddlewareSchema } from "@vitnode/api/modules/middleware/middleware.schema";
import type z from "zod";

import {
  EnvelopeIcon,
  EnvelopeSimpleOpenIcon,
} from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { AutoForm } from "@/components/form/auto-form";
import { AutoFormInput } from "@/components/form/fields/input";
import { InputGroupAddon } from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";

import type {
  PasswordReset,
  PasswordResetSubmitValues,
} from "./use-password-reset-form";

import { AuthCardHeading, AuthMark } from "../../auth-card";
import { readRememberedEmail } from "../../remembered-email";
import { PasswordResetContent } from "../password-reset-content";
import { createPasswordResetFormSchema } from "./schema";

type Captcha = z.infer<typeof routeMiddlewareSchema>["captcha"];

const PasswordResetRequestStep = ({
  captcha,
  onSend,
}: {
  captcha?: Captcha;
  onSend: (values: PasswordResetSubmitValues) => Promise<void>;
}) => {
  const t = useTranslations("core.auth.reset_password");
  const formSchema = createPasswordResetFormSchema(
    { invalidEmail: t("address.invalid") },
    { defaultEmail: readRememberedEmail() },
  );

  return (
    <AutoForm
      captcha={captcha}
      fields={[
        {
          id: "email",
          component: props => (
            <AutoFormInput
              {...props}
              autoComplete="email"
              autoFocus
              inputMode="email"
              label={t("address.label")}
            >
              <InputGroupAddon>
                <EnvelopeIcon aria-hidden weight="duotone" />
              </InputGroupAddon>
            </AutoFormInput>
          ),
        },
      ]}
      formSchema={formSchema}
      onSubmit={async ({ email }, _form, { captchaToken }) => {
        await onSend({ captchaToken, email });
      }}
      submitButtonProps={{
        className: "w-full",
        children: (
          <>
            <EnvelopeIcon aria-hidden weight="duotone" />
            {t("submit")}
          </>
        ),
      }}
    />
  );
};

export const PasswordResetSteps = ({
  captcha,
  invalidLink = false,
  reset,
}: {
  captcha?: Captcha;
  invalidLink?: boolean;
  reset: PasswordReset;
}) => {
  const t = useTranslations("core.auth.reset_password");

  const onBack = invalidLink ? undefined : reset.back;

  if (reset.step.kind === "sent") {
    return (
      <PasswordResetContent onBack={onBack}>
        <div
          className="flex flex-col items-center gap-3 text-center"
          role="status"
        >
          <AuthMark>
            <EnvelopeSimpleOpenIcon
              aria-hidden
              className="text-success size-10"
              weight="duotone"
            />
          </AuthMark>
          <AuthCardHeading
            description={
              <>
                {t("confirmation.desc")}{" "}
                <strong className="text-foreground font-medium wrap-anywhere">
                  {reset.step.email}
                </strong>
              </>
            }
            title={t("confirmation.title")}
          />
          <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
            {t("confirmation.check_spam")}
          </p>
        </div>
      </PasswordResetContent>
    );
  }

  return (
    <PasswordResetContent
      description={invalidLink ? t("invalid_link.desc") : t("desc")}
      onBack={onBack}
      title={invalidLink ? t("invalid_link.title") : t("title")}
    >
      <PasswordResetRequestStep captcha={captcha} onSend={reset.send} />
    </PasswordResetContent>
  );
};

export const PasswordResetTrigger = ({
  children,
  isSending,
  onClick,
}: {
  children: React.ReactNode;
  isSending: boolean;
  onClick: () => void;
}) => (
  <button
    aria-busy={isSending}
    className="text-primary relative inline-flex cursor-pointer items-center gap-1.5 underline-offset-4 hover:underline disabled:cursor-default disabled:opacity-60 pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-top-4 pointer-coarse:after:-bottom-3"
    disabled={isSending}
    onClick={onClick}
    onMouseDown={event => {
      event.preventDefault();
    }}
    type="button"
  >
    {isSending ? <Spinner aria-hidden className="size-3.5" /> : null}
    {children}
  </button>
);
