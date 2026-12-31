import { StackTrace } from "@vitnode/core/components/ui/stack-trace";

const LOG = [
  "TypeError: Cannot read properties of null (reading 'trim')",
  "    at readTitle (/app/src/import/read-title.ts:14:26)",
  "    at parseRow (/app/src/import/parse-row.ts:31:17)",
  "    at onRecord (/app/node_modules/csv-parse/lib/api/index.js:402:27)",
  "    at parse (/app/node_modules/csv-parse/lib/api/index.js:288:14)",
  "    at transform (/app/node_modules/csv-parse/lib/index.js:61:20)",
  "    at write (node:internal/streams/transform:171:8)",
  "    at importArticles (/app/src/import/articles.ts:58:9)",
  "    at /app/src/queue/worker.ts:77:9",
  "",
  "Import: articles-march.csv",
  "Rows read: 57 of 248",
].join("\n");

const CODE = {
  "/app/src/import/articles.ts": {
    first: 56,
    text: [
      "  const file = await storage.open(job.fileId);",
      "  const parser = createParser({ columns: true, onRecord: parseRow });",
      "  await pipeline(file.stream, decode(file.encoding), parser, saveRows(job));",
      "  return parser.info.records;",
      "}",
    ].join("\n"),
  },
  "/app/src/import/parse-row.ts": {
    first: 29,
    text: [
      "export const parseRow = (row: Row): Article => {",
      "  const author = findAuthor(row.author);",
      "  const title = readTitle(row);",
      "  const slug = slugify(title);",
      "  return { author, slug, title };",
    ].join("\n"),
  },
  "/app/src/import/read-title.ts": {
    first: 12,
    text: [
      "const readTitle = (row: Row) => {",
      "  const heading = row.title ?? row.heading;",
      "  const title = row.name.trim();",
      "  return heading || title;",
      "};",
    ].join("\n"),
  },
  "/app/src/queue/worker.ts": {
    first: 75,
    text: [
      "for await (const job of queue) {",
      "  log.info(`Started ${job.name}`);",
      "  await handlers[job.name](job);",
      "  await queue.finish(job.id);",
      "}",
    ].join("\n"),
  },
};

const StackTracePreview = () => (
  <StackTrace
    className="not-prose w-full max-w-2xl"
    code={({ file }) => CODE[file as keyof typeof CODE]}
    labels={{
      copy: "Copy summary",
      fullLog: "Full log",
      library: (count, names) => `${count} in ${names}`,
      line: line => `line ${line}`,
      steps: "Steps, latest first",
      summary: (steps, own) => `${steps} steps, ${own} in your files`,
      title: "Import log",
    }}
    value={LOG}
  />
);

export default StackTracePreview;
