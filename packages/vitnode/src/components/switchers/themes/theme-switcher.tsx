import { MoonIcon, SunIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { useTheme } from "../../theme-provider";
import { Button } from "../../ui/button";

export const ThemeSwitcher = () => {
  const { setTheme, resolvedTheme } = useTheme();
  const t = useTranslations("core.global");

  return (
    <Button
      aria-label={t("theme_switcher")}
      className="relative"
      onClick={() => {
        const nextTheme = resolvedTheme === "dark" ? "light" : "dark";
        setTheme(nextTheme);
      }}
      size="icon"
      variant="ghost"
    >
      <SunIcon
        aria-hidden
        className="size-[1.2rem] scale-100 rotate-0 opacity-100 transition-[scale,rotate,opacity] motion-reduce:transition-none dark:scale-50 dark:-rotate-90 dark:opacity-0"
        weight="duotone"
      />
      <MoonIcon
        aria-hidden
        className="absolute size-[1.2rem] scale-50 rotate-90 opacity-0 transition-[scale,rotate,opacity] motion-reduce:transition-none dark:scale-100 dark:rotate-0 dark:opacity-100"
        weight="duotone"
      />
    </Button>
  );
};
