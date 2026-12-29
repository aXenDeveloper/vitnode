import { CaretDownIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";
import { z } from "zod";

import {
  AutoForm,
  AutoFormSubmitButton,
  setFormFieldError,
} from "@/components/form/auto-form";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

import { mfaCodeSchema } from "../../mfa-code/mfa-code";
import { AuthenticatorCodeInput } from "../../mfa-code/mfa-code-fields";
import { QrCode } from "./qr-code";

/** A new authenticator secret: the base32 key and its `otpauth://` link. */
export interface AuthenticatorSecret {
  secret: string;
  uri: string;
}

/** The base32 key in groups of four, for typing it in by hand. */
const groupKey = (secret: string): string =>
  secret.match(/.{1,4}/g)?.join(" ") ?? secret;

/** The QR code to scan with an authenticator app, and the key to type instead. */
export const AuthenticatorKey = ({ secret, uri }: AuthenticatorSecret) => {
  const t = useTranslations("core.auth.settings.two_factor.setup.scan");

  return (
    <div className="flex flex-col items-center gap-3">
      <QrCode
        className="aspect-square h-auto w-48 max-w-full"
        label={t("qr_label")}
        value={uri}
      />
      <Collapsible className="w-full text-sm">
        <CollapsibleTrigger className="group/manual text-primary focus-visible:ring-ring/50 inline-flex cursor-pointer items-center gap-1.5 rounded-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3 pointer-coarse:min-h-11">
          {t("manual")}
          <CaretDownIcon
            aria-hidden="true"
            className="ease-fluid size-4 shrink-0 transition-transform duration-200 group-aria-expanded/manual:rotate-180 motion-reduce:transition-none"
          />
        </CollapsibleTrigger>
        <CollapsibleContent className="ease-fluid h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-250 data-ending-style:h-0 data-ending-style:opacity-0 data-ending-style:duration-180 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-[opacity]">
          {/* Padding, not a margin: the panel's height has to include it. */}
          <div className="pt-2">
            <p className="bg-muted text-foreground rounded-lg p-3 text-center font-mono tracking-wide break-all select-all">
              {groupKey(secret)}
            </p>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
};

/** Confirms a new authenticator app with the first code it shows. */
export const FirstCodeForm = ({
  autoFocus,
  disabled,
  label,
  onSubmit,
  submitLabel,
  wrongCode,
}: {
  autoFocus?: boolean;
  disabled?: boolean;
  /** Names the app when the member has two at hand. */
  label?: string;
  /** `"mfa_invalid"` marks the code as wrong; handle anything else inside. */
  onSubmit: (code: string) => Promise<"mfa_invalid" | undefined>;
  submitLabel: React.ReactNode;
  /** What the field says after `"mfa_invalid"`. */
  wrongCode?: string;
}) => {
  const t = useTranslations("core.auth.settings.two_factor.setup.scan");

  return (
    <AutoForm
      disableBeforeUnload
      fields={[
        {
          id: "code",
          component: props => (
            <AuthenticatorCodeInput
              {...props}
              autoFocus={autoFocus}
              label={label ?? t("code")}
              submitOnComplete={!disabled}
            />
          ),
        },
      ]}
      formSchema={z.object({
        code: mfaCodeSchema("totp", t("code_invalid")),
      })}
      layout={({ code }) => (
        <>
          {code}
          <AutoFormSubmitButton className="w-full" disabled={disabled}>
            {submitLabel}
          </AutoFormSubmitButton>
        </>
      )}
      mode="onSubmit"
      onSubmit={async ({ code }, form) => {
        if ((await onSubmit(code)) === "mfa_invalid") {
          setFormFieldError(form, "code", wrongCode ?? t("code_wrong"));
        }
      }}
    />
  );
};
