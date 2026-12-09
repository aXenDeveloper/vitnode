import { useTranslations } from "use-intl";

/** The id of the element {@link SkipToContent} moves focus to. */
export const MAIN_CONTENT_ID = "main-content";

/**
 * A "Skip to content" link, invisible until focused, that lets keyboard users
 * jump past the header and navigation. Render it first in a layout and put
 * `id={MAIN_CONTENT_ID}` with `tabIndex={-1}` on the content it skips to.
 * Focus moves without changing the URL hash.
 */
export const SkipToContent = () => {
  const t = useTranslations("core.global");

  return (
    <a
      className="bg-background text-foreground focus-visible:ring-ring/50 sr-only rounded-md border px-3 py-2 text-sm font-medium shadow-md outline-none focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-100 focus-visible:ring-3"
      href={`#${MAIN_CONTENT_ID}`}
      onClick={event => {
        const target = document.getElementById(MAIN_CONTENT_ID);
        if (!target) return;
        event.preventDefault();
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: "start" });
      }}
    >
      {t("skip_to_content")}
    </a>
  );
};
