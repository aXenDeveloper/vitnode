import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import {
  ArrowLeftIcon,
  BookOpenTextIcon,
  HouseIcon,
  LockKeyIcon,
  ShieldCheckIcon,
  SignOutIcon,
} from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";

import { AuthCard, AuthCardHeading, AuthMark } from "../../auth-card";

const FACTS = [
  { icon: SignOutIcon, key: "signed_out" },
  { icon: ShieldCheckIcon, key: "nothing_lost" },
  { icon: BookOpenTextIcon, key: "still_read" },
] as const satisfies { icon: PhosphorIcon; key: string }[];

/**
 * Shown to a member on hold once they proved the account is theirs. It never
 * says why, until when or who placed the hold: those stay in the AdminCP.
 */
export const AccountHoldStep = ({ onBack }: { onBack: () => void }) => {
  const t = useTranslations("core.auth.sign_in.account_hold");

  return (
    <AuthCard
      footer={
        <Button onClick={onBack} size="sm" type="button" variant="link">
          <ArrowLeftIcon aria-hidden className="rtl:rotate-180" />
          {t("back")}
        </Button>
      }
      form={
        <>
          <div className="flex flex-col items-center gap-3 text-center">
            <AuthMark>
              <LockKeyIcon
                aria-hidden
                className="text-warn size-10"
                weight="duotone"
              />
            </AuthMark>
            <AuthCardHeading description={t("desc")} title={t("title")} />
          </div>
          <ul className="flex flex-col gap-4">
            {FACTS.map(({ icon: Icon, key }) => (
              <li className="flex items-start gap-3" key={key}>
                <span className="bg-muted flex size-8 shrink-0 items-center justify-center rounded-lg">
                  <Icon aria-hidden className="size-4" weight="duotone" />
                </span>
                <div className="flex min-w-0 flex-col text-sm leading-relaxed">
                  <span className="text-foreground font-medium">
                    {t(`${key}.title`)}
                  </span>
                  <span className="text-muted-foreground text-pretty">
                    {t(`${key}.desc`)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <Button
            className="w-full"
            nativeButton={false}
            render={<Link to="/" />}
            variant="outline"
          >
            <HouseIcon aria-hidden weight="duotone" />
            {t("guest")}
          </Button>
        </>
      }
    />
  );
};
