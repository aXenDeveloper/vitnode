import { DeleteBulkAction } from "@/docs/delete-bulk-action";
import { type ColumnDef, DataTable } from "@/docs/preview-data-table";

interface DemoUser {
  email: string;
  id: number;
  name: string;
  role: string;
}

const columns: ColumnDef<DemoUser>[] = [
  { accessorKey: "name", header: "Name" },
  { accessorKey: "email", header: "Email" },
  { accessorKey: "role", header: "Role" },
];

const edges: DemoUser[] = [
  { id: 1, name: "John Doe", email: "jon_doe@mail.com", role: "Admin" },
  { id: 2, name: "Jane Smith", email: "jane_smith@mail.com", role: "Editor" },
  {
    id: 3,
    name: "Alice Johnson",
    email: "alice_johnson@mail.com",
    role: "Viewer",
  },
  { id: 4, name: "Bob Brown", email: "bob_brown@mail.com", role: "Admin" },
];

export default function DataTableBulkActionsExample() {
  return (
    <DataTable
      bulkActions={<DeleteBulkAction />}
      columns={columns}
      edges={edges}
      id="users-bulk-table"
      order={{
        defaultOrder: {
          column: "name",
          order: "asc",
        },
      }}
      pageInfo={{
        count: edges.length,
        currentPage: 1,
        endCursor: null,
        hasNextPage: false,
        hasPreviousPage: false,
        pageSize: 10,
        startCursor: null,
        totalCount: edges.length,
        totalPages: 1,
      }}
    />
  );
}
