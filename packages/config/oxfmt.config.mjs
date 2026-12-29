import { defineConfig } from "oxfmt";

export default defineConfig({
  singleQuote: false,
  arrowParens: "avoid",
  trailingComma: "all",
  printWidth: 80,
  sortImports: {
    groups: [
      ["type-external", "type-builtin"],
      ["value-builtin", "value-external"],
      "type-internal",
      "value-internal",
      ["type-parent", "type-sibling", "type-index"],
      ["value-parent", "value-sibling", "value-index"],
      "unknown",
    ],
  },
  sortPackageJson: false,
  sortTailwindcss: {
    functions: ["cn"],
  },
});
