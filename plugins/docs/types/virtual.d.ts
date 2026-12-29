declare module "virtual:vitnode-docs" {
  import type { TOCItemType } from "fumadocs-core/toc";
  import type { MDXContent } from "mdx/types";

  import type { DocsFile, DocsFolder, ResolvedDocsOptions } from "@/options";

  export const docsOptions: ResolvedDocsOptions;
  export const files: DocsFile[];
  export const folders: DocsFolder[];
  export function loadMarkdown(file: string): Promise<string>;
  export function loadMdx(file: string): Promise<{
    default: MDXContent;
    toc: TOCItemType[];
  }>;
}
