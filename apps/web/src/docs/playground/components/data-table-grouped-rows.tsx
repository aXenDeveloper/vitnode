import type { Icon as PhosphorIcon } from '@phosphor-icons/react'

import {
  ChatsIcon,
  CheckCircleIcon,
  FileTextIcon,
  ProhibitIcon,
  ShoppingCartIcon,
} from '@phosphor-icons/react/ssr'
import { Badge } from '@vitnode/core/components/ui/badge'

import { type ColumnDef, DataTable } from '../../preview-data-table'
import { definePlayground, PlaygroundSelect } from '../shell'

interface DemoPlugin {
  category: 'Commerce' | 'Community' | 'Content'
  id: number
  name: string
  status: 'Disabled' | 'Enabled'
  version: string
}

const plugins: DemoPlugin[] = [
  {
    id: 1,
    name: 'Blog',
    category: 'Content',
    version: '2.4.0',
    status: 'Enabled',
  },
  {
    id: 2,
    name: 'Wiki',
    category: 'Content',
    version: '1.1.3',
    status: 'Disabled',
  },
  {
    id: 3,
    name: 'Docs',
    category: 'Content',
    version: '3.0.1',
    status: 'Enabled',
  },
  {
    id: 4,
    name: 'Forum',
    category: 'Community',
    version: '5.2.0',
    status: 'Enabled',
  },
  {
    id: 5,
    name: 'Chat',
    category: 'Community',
    version: '0.9.8',
    status: 'Disabled',
  },
  {
    id: 6,
    name: 'Shop',
    category: 'Commerce',
    version: '1.0.0',
    status: 'Enabled',
  },
]

const columns: ColumnDef<DemoPlugin>[] = [
  {
    accessorKey: 'name',
    header: 'Plugin',
    cell: ({ row }) => <span className="font-medium">{row.name}</span>,
  },
  {
    accessorKey: 'version',
    header: 'Version',
    cell: ({ row }) => (
      <span className="font-mono text-xs tabular-nums">{row.version}</span>
    ),
  },
  {
    accessorKey: 'status',
    header: 'Status',
    align: 'right',
    cell: ({ row }) => (
      <Badge variant={row.status === 'Enabled' ? 'success' : 'outline'}>
        {row.status}
      </Badge>
    ),
  },
]

const KEYS = ['category', 'status'] as const
const LABELS = ['key', 'icon + key'] as const

interface Values extends Record<string, unknown> {
  key: (typeof KEYS)[number]
  label: (typeof LABELS)[number]
}

const GROUP_ICONS: Record<string, PhosphorIcon> = {
  Commerce: ShoppingCartIcon,
  Community: ChatsIcon,
  Content: FileTextIcon,
  Disabled: ProhibitIcon,
  Enabled: CheckCircleIcon,
}

const GroupLabel = ({ name }: { name: string }) => {
  const Icon = GROUP_ICONS[name] ?? FileTextIcon

  return (
    <span className="inline-flex items-center gap-2">
      <Icon
        aria-hidden
        className="text-muted-foreground size-4"
        weight="duotone"
      />
      {name}
    </span>
  )
}

export default definePlayground<Values>({
  initial: { key: 'category', label: 'key' },
  controls: {
    key: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={(key) =>
            set({ key: key.split('.').pop() as Values['key'] })
          }
          options={KEYS.map((key) => `(plugin) => plugin.${key}`)}
          value={`(plugin) => plugin.${values.key}`}
        />
      ),
    },
    label: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={(label) => set({ label: label as Values['label'] })}
          options={LABELS}
          value={values.label}
        />
      ),
    },
  },
  render: (values) => (
    <div className="w-full">
      <DataTable
        columns={columns}
        edges={plugins}
        groupBy={{
          key: (plugin) => plugin[values.key],
          label:
            values.label === 'key'
              ? undefined
              : (group) => <GroupLabel name={group.key} />,
        }}
        id="plugins-grouped-table"
        order={{ defaultOrder: { column: 'name', order: 'asc' } }}
        pageInfo={{
          count: plugins.length,
          currentPage: 1,
          endCursor: null,
          hasNextPage: false,
          hasPreviousPage: false,
          pageSize: 10,
          startCursor: null,
          totalCount: plugins.length,
          totalPages: 1,
        }}
      />
    </div>
  ),
  code: (values) => {
    const key = `key: (plugin) => plugin.${values.key}`

    return {
      name: 'ContentDataTable',
      props: {
        id: 'plugins-table',
        groupBy: {
          expression:
            values.label === 'key'
              ? `{ ${key} }`
              : // The prop always breaks onto its own line, so the object is indented under it.
                `{\n    ${key},\n    label: (group) => <GroupLabel name={group.key} />,\n  }`,
        },
        columns: { expression: 'columns' },
        edges: { expression: 'data.edges' },
        pageInfo: { expression: 'data.pageInfo' },
        order: {
          expression: "{ defaultOrder: { column: 'name', order: 'asc' } }",
        },
      },
    }
  },
  stageClassName: 'p-3 sm:p-6',
})
