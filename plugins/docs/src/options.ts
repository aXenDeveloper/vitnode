export interface DocsOptions {
  baseUrl?: string;
  dir?: string;
  source?: "files" | "admin" | "hybrid";
  showSource?: boolean;
  repository?: { url: string; branch: string; path: string };
}

export const resolveDocsOptions = (options: DocsOptions = {}) => {
  const baseUrl = options.baseUrl ?? "/docs";
  if (!/^\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/i.test(baseUrl)) {
    throw new Error("[Docs] Expected an absolute path such as /docs or /help.");
  }
  if (options.repository) {
    const url = new URL(options.repository.url);
    if (url.protocol !== "https:" || url.username || url.password) {
      throw new Error("[Docs] Expected a public HTTPS repository URL.");
    }
  }

  return {
    baseUrl,
    dir: options.dir ?? "content/docs",
    repository: options.repository,
    showSource: options.showSource ?? false,
    source: options.source ?? "hybrid",
  };
};

export type ResolvedDocsOptions = ReturnType<typeof resolveDocsOptions>;

export interface DocsFile {
  path: string;
  file: string;
  title: string;
  description?: string;
  icon?: string;
  locale?: string;
}

export interface DocsFolder {
  path: string;
  title?: string;
  icon?: string;
  pages?: string[];
  root?: boolean | string;
}
