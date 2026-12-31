import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { ToolCatalog } from "@vitnode/core/components/ui/tool-catalog";

const TOOLS = [
  {
    description: "Read one published article with its categories.",
    inputs: [
      { name: "articleId", required: true },
      { name: "locale", required: false },
    ],
    name: "read_article",
  },
  {
    description: "Find topics by words in the title or the first post.",
    inputs: [
      { name: "query", required: true },
      { name: "forumId", required: false },
      { name: "limit", required: false },
    ],
    name: "search_topics",
  },
  {
    description: "Save a new article as a draft for review.",
    inputs: [
      { name: "title", required: true },
      { name: "content", required: true },
      { name: "categoryId", required: false },
    ],
    name: "create_draft",
  },
  {
    description: "List the blog categories a visitor can open.",
    inputs: [],
    name: "list_categories",
  },
];

const ToolCatalogReadOnly = () => (
  <Card className="not-prose w-full" variant="secondary">
    <CardHeader>
      <CardTitle render={<h3 />}>Editorial agent tools</CardTitle>
    </CardHeader>
    <CardContent>
      <ToolCatalog
        labels={{
          empty: "No tools available",
          noInputs: "This tool takes no inputs.",
          noMatches: "No tools match your search",
          required: "Required",
          search: "Search tools",
        }}
        tools={TOOLS}
      />
    </CardContent>
    <CardFooter>Open a tool to see its inputs.</CardFooter>
  </Card>
);

export default ToolCatalogReadOnly;
