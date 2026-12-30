import { CodeBlock } from "@vitnode/core/components/ui/code-block";

const plugin = `import { buildPlugin } from "@vitnode/core/lib/plugin"
import messages from "./locales"
import { manifest } from "./manifest.gen"
import { routes } from "./routes"

export const blogPlugin = () =>
  buildPlugin({
    manifest,
    localeFiles: { en: "@vitnode/blog/locales/en.json" },
    messages,
    routes,
  })`;

const CodeBlockExample = () => (
  <div className="not-prose flex w-full min-w-0 flex-col gap-3">
    <CodeBlock
      code={plugin}
      filename="plugins/blog/src/config.tsx"
      highlightLines={[9, 10]}
      language="ts"
      showLineNumbers
    />
    <CodeBlock code={"bun run build:plugins\nbun run dev"} language="bash" />
  </div>
);

export default CodeBlockExample;
