const RECENT_PAGES_KEY = "vitnode-admin-search-recent";
const MAX_RECENT_PAGES = 4;

export const readRecentPages = (): string[] => {
  try {
    const raw = window.localStorage.getItem(RECENT_PAGES_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];

    return Array.isArray(parsed)
      ? parsed
          .filter(entry => typeof entry === "string")
          .slice(0, MAX_RECENT_PAGES)
      : [];
  } catch {
    return [];
  }
};

export const rememberRecentPage = (href: string) => {
  try {
    window.localStorage.setItem(
      RECENT_PAGES_KEY,
      JSON.stringify(
        [href, ...readRecentPages().filter(entry => entry !== href)].slice(
          0,
          MAX_RECENT_PAGES,
        ),
      ),
    );
  } catch {
    return;
  }
};
