import type { ContentLabelTranslator } from "@vitnode/api/content/admin/labels";

import { PlusIcon } from "@phosphor-icons/react/ssr";
import { useQueries } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useTranslations } from "use-intl";

import type { RegisteredFrontendContentType } from "@/content/index";

import { Button } from "@/components/ui/button";
import {
  CONTENT_PERMISSIONS,
  contentCreateHref,
  contentFrontendRegistry,
} from "@/content/index";
import {
  contentLabelsFrom,
  contentNounArgs,
} from "@/views/admin/views/content/content-labels";

import { useAdminPermission } from "../permissions";
import { contentRequiredRelationQueries } from "./query";
import { ContentFormDialogSlot } from "./slot-render";
import { contentAdminSlots } from "./slots";

/**
 * The first required relation with nothing to pick, so the create button can
 * say why it is off. The list loader warms these during SSR. A check that fails
 * does not block: the form itself still reports a missing value.
 */
const useMissingRelationTarget = (
  entry: RegisteredFrontendContentType,
  enabled: boolean,
) => {
  const checks = contentRequiredRelationQueries(entry);
  const results = useQueries({
    queries: checks.map(({ query }) => ({ ...query, enabled })),
  });

  return checks.find((_, index) => results[index]?.data === false)?.relation;
};

export const ContentCreateAction = ({
  entry,
  singular,
}: {
  entry: RegisteredFrontendContentType;
  singular: string;
}) => {
  const { definition, pluginId } = entry;
  const t = useTranslations("core.content.create");
  const tLabels = useTranslations() as unknown as ContentLabelTranslator;
  const canCreate = useAdminPermission({
    module: definition.permissionModule,
    permission: CONTENT_PERMISSIONS.create,
    plugin: pluginId,
  });
  const missing = useMissingRelationTarget(entry, canCreate);
  const formDialog = contentAdminSlots().FormDialog;

  if (!canCreate) return null;

  const label = t("title", contentNounArgs(singular));

  if (missing) {
    const targetEntry = contentFrontendRegistry().byId(
      missing.targetContentTypeId,
    );
    const targetName = targetEntry
      ? contentLabelsFrom(targetEntry, tLabels).singular
      : missing.targetContentTypeId;

    return (
      <Button
        disabled
        disabledTooltip={t("missing_relation", {
          ...contentNounArgs(singular),
          target: contentNounArgs(targetName).noun,
        })}
      >
        <PlusIcon aria-hidden="true" />
        {label}
      </Button>
    );
  }

  if (definition.admin.create.mode === "page") {
    return (
      <Button
        nativeButton={false}
        render={<Link to={contentCreateHref(definition)} />}
      >
        <PlusIcon aria-hidden />
        {label}
      </Button>
    );
  }

  if (!formDialog) return null;

  return (
    <ContentFormDialogSlot
      action="create"
      dialog={formDialog}
      entry={entry}
      singular={singular}
    >
      <Button>
        <PlusIcon aria-hidden />
        {label}
      </Button>
    </ContentFormDialogSlot>
  );
};
