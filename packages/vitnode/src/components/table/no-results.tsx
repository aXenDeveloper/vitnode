import { useTranslations } from "use-intl";

import { EmptyTitle, EmptyDescription } from "../ui/empty";

export const NoResultsDataTable = ({
  description,
  title,
}: {
  description?: string;
  title?: string;
}) => {
  const t = useTranslations("core.global.no_results");

  return (
    <>
      <EmptyTitle>{title ?? t("title")}</EmptyTitle>
      <EmptyDescription>{description ?? t("desc")}</EmptyDescription>
    </>
  );
};
