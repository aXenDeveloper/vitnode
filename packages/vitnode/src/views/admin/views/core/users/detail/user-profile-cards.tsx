import {
  IdentificationCardIcon,
  PencilIcon,
  SlidersHorizontalIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useFormatter, useTranslations } from "use-intl";

import { useLanguages } from "@/components/languages-provider";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardDescription,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@/components/ui/card";
import { Dialog, DialogTrigger } from "@/components/ui/dialog";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { timeZoneLabel } from "@/views/auth/settings/overview/time-zone-update";

import type { UpdateAdminUser } from "./user-fields-content";
import type { AdminUserDetail } from "./user-query";

import { EditSheetContent } from "./edit-sheet-content";

const PersonalForm = React.lazy(async () =>
  import("./user-profile-forms").then(module => ({
    default: module.PersonalForm,
  })),
);

const PreferencesForm = React.lazy(async () =>
  import("./user-profile-forms").then(module => ({
    default: module.PreferencesForm,
  })),
);

export const DetailRow = ({
  children,
  label,
}: {
  children: React.ReactNode;
  label: string;
}) => (
  <div className="flex items-baseline justify-between gap-4 py-2.5">
    <dt className="text-muted-foreground shrink-0 text-sm">{label}</dt>
    <dd className="text-foreground min-w-0 truncate text-end text-sm">
      {children}
    </dd>
  </div>
);

export const DetailFrame = ({
  action,
  children,
  contentClassName,
  description,
  icon: Icon,
  title,
}: {
  action?: React.ReactNode;
  children: React.ReactNode;
  contentClassName?: string;
  description?: React.ReactNode;
  icon: React.ElementType<{ className?: string; weight?: "duotone" }>;
  title: React.ReactNode;
}) => {
  const titleId = React.useId();

  return (
    <Card
      aria-labelledby={titleId}
      className="w-full"
      render={<section />}
      variant="secondary"
    >
      <CardHeader>
        <CardTitle
          className="flex items-center gap-2"
          id={titleId}
          render={<h2 />}
        >
          <Icon
            aria-hidden
            className="text-muted-foreground size-4 shrink-0"
            weight="duotone"
          />
          {title}
        </CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
        {action ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      <CardPanel>
        <div className={cn("p-4", contentClassName)}>{children}</div>
      </CardPanel>
    </Card>
  );
};

const EditGroupDialog = ({
  children,
  description,
  label,
  title,
}: {
  children: React.ReactNode;
  description: string;
  label: string;
  title: string;
}) => (
  <Dialog>
    <TooltipWithContent text={label}>
      <DialogTrigger
        render={<Button aria-label={label} size="icon-sm" variant="ghost" />}
      >
        <PencilIcon aria-hidden weight="duotone" />
      </DialogTrigger>
    </TooltipWithContent>
    <EditSheetContent description={description} title={title}>
      {children}
    </EditSheetContent>
  </Dialog>
);

export const UserPersonalCard = ({
  canEdit,
  onUpdate,
  user,
}: {
  canEdit: boolean;
  onUpdate: UpdateAdminUser;
  user: AdminUserDetail;
}) => {
  const t = useTranslations("admin.user.show.personal");
  const format = useFormatter();
  const realName = [user.firstName, user.lastName].filter(Boolean).join(" ");
  const notSet = <span className="text-muted-foreground">{t("notSet")}</span>;

  return (
    <DetailFrame
      action={
        canEdit ? (
          <EditGroupDialog
            description={t("editDesc")}
            label={t("edit")}
            title={t("title")}
          >
            <PersonalForm onUpdate={onUpdate} user={user} />
          </EditGroupDialog>
        ) : null
      }
      icon={IdentificationCardIcon}
      title={t("title")}
    >
      <dl className="divide-border -my-2.5 flex flex-col divide-y">
        <DetailRow label={t("memberId")}>
          <span className="tabular-nums">#{user.id}</span>
        </DetailRow>
        <DetailRow label={t("realName")}>
          {realName ? (
            <>
              {realName}
              {!user.showRealName && (
                <span className="text-muted-foreground"> · {t("hidden")}</span>
              )}
            </>
          ) : (
            notSet
          )}
        </DetailRow>
        <DetailRow label={t("headline")}>{user.headline ?? notSet}</DetailRow>
        <DetailRow label={t("phone")}>
          {user.phone ? (
            <span className="tabular-nums">{user.phone}</span>
          ) : (
            notSet
          )}
        </DetailRow>
        <DetailRow label={t("birthday")}>
          {user.birthday
            ? format.dateTime(new Date(user.birthday), {
                dateStyle: "long",
                timeZone: "UTC",
              })
            : notSet}
        </DetailRow>
      </dl>
    </DetailFrame>
  );
};

export const UserPreferencesCard = ({
  canEdit,
  onUpdate,
  user,
}: {
  canEdit: boolean;
  onUpdate: UpdateAdminUser;
  user: AdminUserDetail;
}) => {
  const t = useTranslations("admin.user.show.preferences");
  const languages = useLanguages();
  const language =
    languages.find(item => item.code === user.language)?.name ?? user.language;

  return (
    <DetailFrame
      action={
        canEdit ? (
          <EditGroupDialog
            description={t("editDesc")}
            label={t("edit")}
            title={t("title")}
          >
            <PreferencesForm onUpdate={onUpdate} user={user} />
          </EditGroupDialog>
        ) : null
      }
      icon={SlidersHorizontalIcon}
      title={t("title")}
    >
      <dl className="divide-border -my-2.5 flex flex-col divide-y">
        <DetailRow label={t("language")}>{language}</DetailRow>
        <DetailRow label={t("timeZone")}>
          {user.timeZone ? (
            timeZoneLabel(user.timeZone)
          ) : (
            <span className="text-muted-foreground">{t("timeZoneAuto")}</span>
          )}
        </DetailRow>
        <DetailRow label={t("newsletter")}>
          {user.newsletter ? t("subscribed") : t("notSubscribed")}
        </DetailRow>
      </dl>
    </DetailFrame>
  );
};
