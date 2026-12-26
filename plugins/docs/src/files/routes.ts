interface FilePage {
  path: string;
}

interface FileRequest {
  params: { _splat?: string };
}

/** For an existing file-based TanStack site with custom layouts and static assets. */
export function fileDocsRoutes<Page extends FilePage, Collection>(options: {
  index: string;
  moved: (slug: string) => string | undefined;
  redirect: (slug: string) => never;
  page: (slug: string) => Promise<Page>;
  collection: () => Promise<Collection>;
  preload: (collection: Collection, path: string) => Promise<unknown> | void;
  staleTime: number;
}) {
  return {
    index: {
      beforeLoad: () => options.redirect(options.index),
    },
    article: {
      beforeLoad: ({ params }: FileRequest) => {
        const moved = options.moved(params._splat ?? "");
        if (moved) options.redirect(moved);
      },
      loader: async ({ params }: FileRequest) => {
        const [page, collection] = await Promise.all([
          options.page(params._splat ?? ""),
          options.collection(),
        ]);
        await options.preload(collection, page.path);
        return page;
      },
      staleTime: options.staleTime,
    },
  };
}
