declare module "virtual:vitnode-docs" {
  export const docsOptions: import("../src/options").ResolvedDocsOptions;
  export const files: import("../src/options").DocsFile[];
  export const folders: import("../src/options").DocsFolder[];
  export function loadMarkdown(file: string): Promise<string>;
  export function loadMdx(file: string): Promise<{
    default: import("mdx/types").MDXContent;
    toc: import("fumadocs-core/toc").TOCItemType[];
  }>;
}
