import { Badge } from "@vitnode/core/components/ui/badge";

import { resolveLocalTable } from "@/docs/local-table-data";
import { type ColumnDef, DataTable } from "@/docs/preview-data-table";

import { type DemoUser, demoUsers } from "../../previews/data-table-demo-users";
import { definePlayground } from "../shell";

interface Values extends Record<string, unknown> {
  search: boolean;
  searchPlaceholder: string;
}

const columns: ColumnDef<DemoUser>[] = [
  { accessorKey: "name", header: "Name" },
  { accessorKey: "email", header: "Email" },
  {
    accessorKey: "role",
    header: "Role",
    cell: ({ row }) => <Badge variant="outline">{row.role}</Badge>,
  },
];

const defaultOrder = { column: "name", order: "asc" } as const;

export default definePlayground<Values>({
  initial: { search: true, searchPlaceholder: "Search members… try “hopper”" },
  controls: {
    search: { kind: "boolean" },
    searchPlaceholder: {
      kind: "text",
      disabled: values => !values.search,
    },
  },
  render: values => (
    <div className="w-full">
      <DataTable
        columns={columns}
        id="docs-search-table"
        // The table reads the search box once, so a new setup starts fresh.
        key={String(values.search)}
        order={{ columns: ["name"], defaultOrder }}
        resolve={params =>
          resolveLocalTable(demoUsers, params, {
            defaultOrder,
            sortBy: { name: row => row.name },
            searchIn: row => `${row.name} ${row.email}`,
          })
        }
        search={values.search}
        searchPlaceholder={values.searchPlaceholder || undefined}
      />
    </div>
  ),
  code: values => ({
    name: "ContentDataTable",
    props: {
      id: "users-table",
      search: values.search,
      searchPlaceholder:
        values.search && values.searchPlaceholder
          ? values.searchPlaceholder
          : undefined,
      columns: { expression: "columns" },
      edges: { expression: "data.edges" },
      pageInfo: { expression: "data.pageInfo" },
      order: {
        expression: "{ defaultOrder: { column: 'name', order: 'asc' } }",
      },
    },
  }),
  stageClassName: "p-3 sm:p-6",
});
