import { RootProvider } from "fumadocs-ui/provider/tanstack";

import type { DocSaveInput } from "@/api/types";

import { DocsArticle } from "@/public/article";

export default function Preview({ page }: { page: DocSaveInput }) {
  return (
    <RootProvider search={{ enabled: false }} theme={{ enabled: false }}>
      <article className="prose max-w-none min-w-0 wrap-anywhere">
        <h2>{page.title}</h2>
        <p>{page.description}</p>
        <DocsArticle content={page.content} />
      </article>
    </RootProvider>
  );
}
