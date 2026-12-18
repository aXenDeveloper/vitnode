import {
  ArrowLeftIcon,
  EnvelopeIcon,
  MailboxIcon,
} from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { useTranslations } from "use-intl";

import { buttonVariants } from "@/components/ui/button";

import { AuthCardHeading, AuthMark } from "../auth-card";
import { AUTH_HREF } from "../auth-link";

export const BackToSignIn = ({ to = AUTH_HREF.signIn }: { to?: string }) => {
  const t = useTranslations("core.auth.verify_email");

  return (
    <Link
      className={buttonVariants({ size: "sm", variant: "link" })}
      replace
      to={to}
    >
      <ArrowLeftIcon aria-hidden className="rtl:rotate-180" weight="duotone" />
      {t("back")}
    </Link>
  );
};

export const AuthEmailAddress = ({ email }: { email: string }) => (
  <div className="bg-muted text-foreground flex items-center gap-3 rounded-lg p-4">
    <EnvelopeIcon
      aria-hidden
      className="text-muted-foreground size-5 shrink-0"
      weight="duotone"
    />
    <span className="text-sm font-medium wrap-anywhere">{email}</span>
  </div>
);

export const EmailSentContent = ({
  description,
  email,
  hint,
  title,
}: {
  description: string;
  email: string;
  hint: string;
  title: string;
}) => (
  <div className="flex min-w-0 flex-col gap-5" role="status">
    <div className="flex flex-col items-center gap-3">
      <AuthMark>
        <MailboxIcon
          aria-hidden
          className="text-success size-10"
          weight="duotone"
        />
      </AuthMark>
      <AuthCardHeading description={description} title={title} />
    </div>
    <AuthEmailAddress email={email} />
    <p className="text-muted-foreground text-center text-sm leading-relaxed text-pretty">
      {hint}
    </p>
  </div>
);
