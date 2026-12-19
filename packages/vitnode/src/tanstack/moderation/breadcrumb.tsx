import { useTranslations } from "use-intl";

export const ModcpBreadcrumb = () => {
  const t = useTranslations("core.moderation.modcp");

  return <>{t("title")}</>;
};

export const ModcpReportsBreadcrumb = () => {
  const t = useTranslations("core.moderation.modcp.reports");

  return <>{t("title")}</>;
};

export const ModcpReportBreadcrumb = ({
  loaderData,
}: {
  loaderData?: { id: number };
}) => {
  const t = useTranslations("core.moderation.modcp.detail");

  return <>{t("title", { id: loaderData?.id ?? 0 })}</>;
};

export const ModcpApprovalsBreadcrumb = () => {
  const t = useTranslations("core.moderation.modcp.approvals");

  return <>{t("title")}</>;
};

export const ModcpApprovalBreadcrumb = ({
  loaderData,
}: {
  loaderData?: { id: number };
}) => {
  const t = useTranslations("core.moderation.modcp.approvals.detail");

  return <>{t("title", { id: loaderData?.id ?? 0 })}</>;
};

export const ModcpWarningsBreadcrumb = () => {
  const t = useTranslations("core.moderation.warn.list");

  return <>{t("title")}</>;
};

export const ModcpAnnouncementsBreadcrumb = () => {
  const t = useTranslations("core.moderation.announcements");

  return <>{t("title")}</>;
};

export const ModcpAnnouncementEditorBreadcrumb = ({
  loaderData,
}: {
  loaderData?: { id: null | number };
}) => {
  const t = useTranslations("core.moderation.announcements.editor");

  return (
    <>
      {loaderData?.id
        ? t("edit_crumb", { id: loaderData.id })
        : t("create_title")}
    </>
  );
};
