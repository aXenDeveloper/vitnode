import { VITNODE_WEBSITE_URL } from "@vitnode/core/lib/docs-links";
import { GLOBAL_NAMESPACE, RouteMessages } from "@vitnode/core/tanstack/i18n";
import { LegalLinks } from "@vitnode/core/tanstack/legal";
import { useSiteMetadata } from "@vitnode/core/tanstack/site-settings";
import { useTranslations } from "use-intl";

export const FOOTER_NAMESPACES = [GLOBAL_NAMESPACE, "app.footer"] as const;

export const MainFooter = () => (
  <RouteMessages namespaces={FOOTER_NAMESPACES}>
    <MainFooterContent />
  </RouteMessages>
);

const linkClassName =
  "hover:text-foreground underline-offset-4 transition-colors hover:underline";

const MainFooterContent = () => {
  const t = useTranslations("app.footer");
  const { title } = useSiteMetadata();

  return (
    <footer className="mt-20 border-t">
      <div className="text-muted-foreground container mx-auto flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-6 text-sm">
        <p className="text-foreground me-auto font-medium">{title}</p>
        {/* Terms of Service and Privacy Policy, once published in the AdminCP. */}
        <LegalLinks className={linkClassName} />
        <p>
          {t.rich("powered_by", {
            link: chunks => (
              <a
                className={linkClassName}
                href={VITNODE_WEBSITE_URL}
                rel="noopener noreferrer"
                target="_blank"
              >
                {chunks}
              </a>
            ),
          })}
        </p>
      </div>
    </footer>
  );
};
