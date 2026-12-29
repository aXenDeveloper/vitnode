import type { LegalDocumentKind } from "@vitnode/api/lib/legal";

import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { legalDocumentPath } from "@vitnode/api/lib/legal";
import React from "react";
import { useTranslations } from "use-intl";

import { legalLinksQueryOptions } from "@/views/legal/legal-query";

import { CookieSettingsButton } from "../cookie-consent/settings-button";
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
  const { data } = useQuery(legalLinksQueryOptions());
  const href = data?.[kind] ? legalDocumentPath(kind) : fallbackHref;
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
   * Adds the "Cookie settings" button after the documents, which opens the
   * cookie preferences dialog for guests and members. Defaults to `true`.
   */
  cookieSettings?: boolean;
  /**
   * The host's own pages, used while nothing has been published in the
   * AdminCP (or the read failed). A document with neither renders no link.
   */
  fallback?: Partial<Record<LegalDocumentKind, string>>;
}

/**
 * Footer links to the Terms of Service and the Privacy Policy published in
 * AdminCP → System → Legal documents, falling back to the host's own pages
 * until a version has been announced, then the "Cookie settings" button. Renders a fragment, so the parent
 * decides the layout. Never suspends: links appear once the read resolves.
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
export const LegalLinks = ({
  className,
  cookieSettings = true,
  fallback,
}: LegalLinksProps) => (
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
      {cookieSettings ? <CookieSettingsButton className={className} /> : null}
    </RouteMessages>
  </React.Suspense>
);
