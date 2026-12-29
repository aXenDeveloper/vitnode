import { mergeAttributes, Node, ReactNodeViewRenderer } from "@tiptap/react";
import {
  giphyMediaUrlOf,
  RICH_TEXT_GIPHY_NODE,
} from "@vitnode/api/content/rich-text/giphy";
import {
  EDITOR_IMAGE_MAX_ALT_LENGTH,
  editorPositiveIntegerOf,
} from "@vitnode/api/lib/shared/editor-uploads";

import {
  mediaFigureAttributes,
  uploadAttribute,
} from "../uploads/node-attributes";
import { EditorGiphyNodeView } from "./giphy-node-view";

const imageOf = (element: HTMLElement) => element.querySelector("img");

const sizeAttribute = (name: "height" | "width") =>
  uploadAttribute<null | number>(null, element =>
    editorPositiveIntegerOf(imageOf(element)?.getAttribute(name) ?? null),
  );

/**
 * A GIF from GIPHY, loaded from GIPHY's own servers. Always registered, so
 * posted GIFs survive editing on a site that later turns search off.
 */
export const EditorGiphy = Node.create({
  name: RICH_TEXT_GIPHY_NODE,
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      src: uploadAttribute<null | string>(null, element =>
        giphyMediaUrlOf(imageOf(element)?.getAttribute("src")),
      ),
      still: uploadAttribute<null | string>(null, element =>
        giphyMediaUrlOf(
          element.querySelector("source")?.getAttribute("srcset"),
        ),
      ),
      alt: uploadAttribute("", element =>
        (imageOf(element)?.getAttribute("alt") ?? "").slice(
          0,
          EDITOR_IMAGE_MAX_ALT_LENGTH,
        ),
      ),
      height: sizeAttribute("height"),
      width: sizeAttribute("width"),
    };
  },

  parseHTML() {
    return [
      {
        tag: "figure.tiptap-giphy",
        getAttrs: element =>
          giphyMediaUrlOf(imageOf(element)?.getAttribute("src")) === null
            ? false
            : null,
      },
    ];
  },

  renderHTML({ node }) {
    const { alt, height, still, textAlign, width } = node.attrs;
    const src = giphyMediaUrlOf(node.attrs.src);
    const stillSrc = giphyMediaUrlOf(still);

    return [
      "figure",
      mergeAttributes(
        { class: "tiptap-giphy" },
        mediaFigureAttributes({ textAlign }),
      ),
      [
        "picture",
        ...(stillSrc === null
          ? []
          : [
              [
                "source",
                {
                  media: "(prefers-reduced-motion: reduce)",
                  srcset: stillSrc,
                },
              ],
            ]),
        [
          "img",
          {
            alt: typeof alt === "string" ? alt : "",
            ...(src === null ? {} : { src }),
            ...(typeof width === "number" && typeof height === "number"
              ? { height, width }
              : {}),
          },
        ],
      ],
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(EditorGiphyNodeView);
  },
});
