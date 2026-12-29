import { richTextToPlainText } from "@vitnode/api/content/rich-text";

import type { DocDetail } from "../api/types";
import type { DocsSearchPage } from "./search-pages";

import { docsOutline } from "./rich-text";

export const adminSearchRecord = (page: DocDetail): DocsSearchPage => {
  const { ids } = docsOutline(page.content);
  let heading: string | undefined;
  return {
    breadcrumbs: page.path.split("/").slice(0, -1),
    title: page.title,
    description: page.description,
    icon: page.icon,
    url: page.path,
    sections: (page.content.content ?? []).map(node => {
      const id = ids.get(node);
      if (id) heading = id;
      return {
        heading,
        isHeading: Boolean(id),
        text: richTextToPlainText(node, { spoilers: "omit" }),
      };
    }),
  };
};
