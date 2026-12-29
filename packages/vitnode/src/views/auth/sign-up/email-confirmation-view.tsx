import { Link } from "@tanstack/react-router";
import React from "react";
import { useTranslations } from "use-intl";

import { AuthCard } from "../auth-card";
import { AUTH_HREF } from "../auth-link";
import { rememberEmail } from "../remembered-email";
import { EmailSentContent } from "../verify-email/verify-email-content";

export const EmailConfirmationView = ({ email }: { email: string }) => {
  const t = useTranslations("core.auth.sign_up.email_confirmation");

  const panel = React.useRef<HTMLDivElement>(null);

  React.useLayoutEffect(() => {
    // Registration can leave the viewport scrolled past the shorter confirmation.
    panel.current?.focus({ preventScroll: true });
    if (window.scrollY) window.scrollTo({ behavior: "instant", top: 0 });
  }, []);

  return (
    <div
      className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 ease-fluid outline-none motion-safe:duration-200"
      ref={panel}
      tabIndex={-1}
    >
      <AuthCard
        footer={t.rich("resend", {
          link: text => (
            <Link
              className="text-foreground decoration-primary relative font-semibold underline underline-offset-4 hover:decoration-2 pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3.5"
              onClick={() => {
                rememberEmail(email);
              }}
              to={AUTH_HREF.verifyEmail}
            >
              {text}
            </Link>
          ),
        })}
        form={
          <EmailSentContent
            description={t("desc")}
            email={email}
            hint={t("check_spam")}
            title={t("title")}
          />
        }
      />
    </div>
  );
};
