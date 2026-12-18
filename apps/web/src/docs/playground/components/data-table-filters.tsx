import type { FilterDataTable } from '@vitnode/core/components/table/filters'

import { Badge } from '@vitnode/core/components/ui/badge'

import { type DemoUser, demoUsers } from '../../examples/data-table-demo-users'
import { resolveLocalTable } from '../../local-table-data'
import { type ColumnDef, DataTable } from '../../preview-data-table'
import { definePlayground, PlaygroundSelect, unlessDefault } from '../shell'

const FILTER_SETS = ['Status', 'Status and Role'] as const

interface Values extends Record<string, unknown> {
  filters: (typeof FILTER_SETS)[number]
  filtersLayout: 'inline' | 'panel'
}

const statusVariant = {
  Active: 'success',
  Banned: 'destructive',
  Invited: 'secondary',
} as const

const columns: ColumnDef<DemoUser>[] = [
  { accessorKey: 'name', header: 'Name' },
  { accessorKey: 'role', header: 'Role' },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({ row }) => (
      <Badge variant={statusVariant[row.status]}>{row.status}</Badge>
    ),
  },
]

const STATUS: FilterDataTable = {
  id: 'status',
  label: 'Status',
  options: [
    { value: 'Active', label: 'Active' },
    { value: 'Invited', label: 'Invited' },
    { value: 'Banned', label: 'Banned' },
  ],
}

const ROLE: FilterDataTable = {
  id: 'role',
  label: 'Role',
  options: [
    { value: 'Admin', label: 'Admin' },
    { value: 'Editor', label: 'Editor' },
    { value: 'Viewer', label: 'Viewer' },
  ],
}

const defaultOrder = { column: 'name', order: 'asc' } as const

export default definePlayground<Values>({
  initial: { filters: 'Status and Role', filtersLayout: 'inline' },
  controls: {
    filters: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={(filters) => set({ filters: filters as Values['filters'] })}
          options={FILTER_SETS}
          value={values.filters}
        />
      ),
    },
    filtersLayout: { kind: 'select' },
  },
  render: (values) => (
    <div className="w-full">
      <DataTable
        columns={columns}
        filters={values.filters === 'Status' ? [STATUS] : [STATUS, ROLE]}
        filtersLayout={values.filtersLayout}
        id="docs-filters-table"
        // Filters keep their picks in the table's URL state, so a new setup starts fresh.
        key={`${values.filters}-${values.filtersLayout}`}
        order={{ defaultOrder }}
        resolve={(params) =>
          resolveLocalTable(demoUsers, params, {
            defaultOrder,
            filters: { role: (row) => row.role, status: (row) => row.status },
            sortBy: { name: (row) => row.name },
          })
        }
        search
      />
    </div>
  ),
  code: (values) => ({
    name: 'ContentDataTable',
    props: {
      id: 'users-table',
      search: true,
      filters: { expression: 'filters' },
      filtersLayout: unlessDefault(values.filtersLayout, 'inline'),
      columns: { expression: 'columns' },
      edges: { expression: 'data.edges' },
      pageInfo: { expression: 'data.pageInfo' },
      order: {
        expression: "{ defaultOrder: { column: 'name', order: 'asc' } }",
      },
    },
  }),
  stageClassName: 'p-3 sm:p-6',
})
