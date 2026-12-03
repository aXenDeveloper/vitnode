import type { Plugin } from "vite";

/** A package folder in `node_modules`, under any package manager's layout. */
const packages = (names: string) =>
  new RegExp(`[\\\\/]node_modules[\\\\/](?:${names})[\\\\/]`);

/**
 * The libraries that get a client chunk of their own, most specific first.
 *
 * A group also takes its modules' dependencies, unless a group with a higher
 * priority already has them - which is why the editor's foundations are listed
 * before the emoji data that depends on them.
 */
export const CLIENT_CHUNK_GROUPS = [
  {
    name: "react",
    priority: 40,
    test: packages("react|react-dom|scheduler"),
  },
  // Without `prosemirror-tables`, which only an editor with tables loads.
  {
    name: "prosemirror",
    priority: 30,
    test: packages(
      "prosemirror-(?!tables[\\\\/])[^\\\\/]+|orderedmap|rope-sequence|w3c-keyname",
    ),
  },
  {
    name: "tiptap",
    priority: 20,
    test: packages("@tiptap[\\\\/](?:core|pm|suggestion)"),
  },
  {
    name: "editor-emoji",
    priority: 10,
    test: packages("@tiptap[\\\\/]extension-emoji"),
  },
];

/**
 * In a production build, keeps a few large libraries out of the chunks that
 * change with every deploy.
 *
 * - **React** leaves the entry chunk. The entry holds the app's own code and
 *   is new on every deploy; React is most of its size and changes only when
 *   React is upgraded, so a returning visitor keeps it cached.
 * - **The editor** is split into ProseMirror, Tiptap's core and the emoji
 *   data set of `@tiptap/extension-emoji`, which the bundler otherwise merges
 *   into one chunk well over the size it warns about. They are fetched in
 *   parallel when an editor is first opened.
 *
 * It changes how modules are grouped into files, never which page loads them.
 */
export const vitNodeClientChunks = (): Plugin => ({
  apply: "build",
  config: () => ({
    environments: {
      client: {
        build: {
          rolldownOptions: {
            output: { codeSplitting: { groups: CLIENT_CHUNK_GROUPS } },
          },
        },
      },
    },
  }),
  name: "vitnode:client-chunks",
});
