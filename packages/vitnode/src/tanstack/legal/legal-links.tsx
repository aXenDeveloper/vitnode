import type { LegalDocumentKind } from "@vitnode/api/lib/legal";

import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { legalDocumentPath } from "@vitnode/api/lib/legal";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { legalHistoryQueryOptions } from "@/views/legal/legal-query";

import { RouteMessages } from "../i18n/route-messages";

const LEGAL_LINK_NAMESPACES = ["core.legal"] as const;

const LegalLink = ({
  className,
  fallbackHref,
  kind,
}: {
  className?: string;
  fallbackHref?: string;
  kind: LegalDocumentKind;
}) => {
  const t = useTranslations("core.legal.kind");
  const locale = useLocale();
  const { data } = useQuery(legalHistoryQueryOptions(kind, locale));
  const published = (data?.versions.length ?? 0) > 0;
  const href = published ? legalDocumentPath(kind) : fallbackHref;
  if (!href) return null;

  return (
    <Link className={className} to={href}>
      {t(kind)}
    </Link>
  );
};

/** Props of {@link LegalLinks}. */
export interface LegalLinksProps {
  /** Class name of each link. */
  className?: string;
  /**
   * The host's own pages, used while nothing has been published in the
   * AdminCP (or the read failed). A document with neither renders no link.
   */
  fallback?: Partial<Record<LegalDocumentKind, string>>;
}

/**
 * Footer links to the Terms of Service and the Privacy Policy published in
 * AdminCP → System → Legal documents, falling back to the host's own pages
 * until a version has been announced. Renders a fragment, so the parent
 * decides the layout. Never suspends: links appear once the reads resolve.
 *
 * @example
 * ```tsx
 * import { LegalLinks } from "@vitnode/core/tanstack/legal";
 *
 * <nav aria-label="Legal" className="flex gap-4">
 *   <LegalLinks className="hover:underline" fallback={{ privacy: "/privacy-policy" }} />
 * </nav>
 * ```
 */
export const LegalLinks = ({ className, fallback }: LegalLinksProps) => (
  <React.Suspense fallback={null}>
    <RouteMessages namespaces={LEGAL_LINK_NAMESPACES}>
      <LegalLink
        className={className}
        fallbackHref={fallback?.terms}
        kind="terms"
      />
      <LegalLink
        className={className}
        fallbackHref={fallback?.privacy}
        kind="privacy"
      />
    </RouteMessages>
  </React.Suspense>
);
