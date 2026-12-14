import type { LegalDocumentKind } from "@vitnode/api/lib/legal";

import { notFound } from "@tanstack/react-router";
import { LEGAL_DOCUMENT_KINDS } from "@vitnode/api/lib/legal";

import type { PluginRouteTranslator } from "@/routing";

import {
  adminLegalDraftQueryOptions,
  adminLegalOverviewQueryOptions,
} from "@/views/admin/views/core/system/legal/legal-admin-query";

import type { AdminScreenContext } from "../screen";

import { requireAdminPermission } from "../screen";

export interface AdminLegalRouteData {
  description: string;
  title: string;
}

export interface AdminLegalEditorRouteData extends AdminLegalRouteData {
  kind: LegalDocumentKind;
}

const LEGAL_MODULE = "legal";

/** The tabs' layout: `legal:can_view`, then both documents (the tabs count their versions). */
export const loadAdminLegalLayout = async ({
  adminAccess,
  queryClient,
  t,
}: AdminScreenContext & {
  t: PluginRouteTranslator;
}): Promise<AdminLegalRouteData> => {
  requireAdminPermission(adminAccess, {
    module: LEGAL_MODULE,
    permission: "can_view",
  });
  await queryClient.query(adminLegalOverviewQueryOptions());

  return {
    description: t("admin.system.legal.desc"),
    title: t("admin.system.legal.title"),
  };
};

/** One document's tab: `legal:can_view` and the overview its table pages through. */
export const loadAdminLegalTab = async ({
  adminAccess,
  queryClient,
}: AdminScreenContext): Promise<undefined> => {
  requireAdminPermission(adminAccess, {
    module: LEGAL_MODULE,
    permission: "can_view",
  });
  await queryClient.query(adminLegalOverviewQueryOptions());
};

/** The editor's loader: `legal:can_edit`, the overview and the draft. */
export const loadAdminLegalEditorRoute = async ({
  adminAccess,
  kind,
  queryClient,
  t,
}: AdminScreenContext & {
  kind: string | undefined;
  t: PluginRouteTranslator;
}): Promise<AdminLegalEditorRouteData> => {
  const documentKind = LEGAL_DOCUMENT_KINDS.find(item => item === kind);
  if (!documentKind) {
    // oxlint-disable-next-line typescript/only-throw-error
    throw notFound();
  }
  requireAdminPermission(adminAccess, {
    module: LEGAL_MODULE,
    permission: "can_edit",
  });
  await Promise.all([
    queryClient.query(adminLegalOverviewQueryOptions()),
    queryClient.query(adminLegalDraftQueryOptions(documentKind)),
  ]);

  const document = t(`core.legal.kind.${documentKind}`);

  return {
    description: t("admin.system.legal.editor.desc"),
    kind: documentKind,
    title: t("admin.system.legal.editor.title", { document }),
  };
};
