import { useTranslations } from "use-intl";

/** A closed block the reader opens. Native `details`, so it works before hydration. */
export const Spoiler = ({ children }: { children?: React.ReactNode }) => {
  const t = useTranslations("core.global.editor.spoiler");

  return (
    <details className="tiptap-spoiler">
      <summary>{t("label")}</summary>
      <div>{children}</div>
    </details>
  );
};
