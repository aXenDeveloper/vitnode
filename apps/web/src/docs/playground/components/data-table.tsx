import type { FilterDataTable } from '@vitnode/core/components/table/filters'

import {
  ArrowCounterClockwiseIcon,
  EnvelopeIcon,
  IdentificationCardIcon,
  PulseIcon,
  UserIcon,
  UsersIcon,
} from '@phosphor-icons/react/ssr'
import { Avatar, AvatarFallback } from '@vitnode/core/components/ui/avatar'
import { Badge } from '@vitnode/core/components/ui/badge'
import { Button } from '@vitnode/core/components/ui/button'
import { CopyButton } from '@vitnode/core/components/ui/copy-button'
import { Label } from '@vitnode/core/components/ui/label'
import { Switch } from '@vitnode/core/components/ui/switch'
import { TooltipWithContent } from '@vitnode/core/components/ui/tooltip'
import { useState } from 'react'
import { toast } from 'sonner'

import { DeleteBulkAction } from '../../delete-bulk-action'
import { type DemoUser, demoUsers } from '../../examples/data-table-demo-users'
import { resolveLocalTable } from '../../local-table-data'
import { type ColumnDef, DataTable } from '../../preview-data-table'
import {
  definePlayground,
  PlaygroundSelect,
  PlaygroundText,
  unlessDefault,
} from '../shell'

const ROW_COUNTS = ['0', '4', '36'] as const

interface Values extends Record<string, unknown> {
  bulkActions: boolean
  bulkActionsPlacement: 'floating' | 'footer'
  customNoResults: boolean
  expandable: boolean
  filters: boolean
  filtersLayout: 'inline' | 'panel'
  groupBy: boolean
  header: boolean
  reorderable: boolean
  rowOpens: boolean
  rows: (typeof ROW_COUNTS)[number]
  search: boolean
  searchPlaceholder: string
  sortable: boolean
}

const statusVariant = {
  Active: 'success',
  Banned: 'destructive',
  Invited: 'warning',
} as const

const columns: ColumnDef<DemoUser>[] = [
  {
    accessorKey: 'name',
    header: (
      <span className="inline-flex items-center gap-1.5 [&_svg]:size-3.5">
        <UserIcon aria-hidden weight="duotone" />
        Name
      </span>
    ),
    cell: ({ row }) => (
      <span className="flex items-center gap-2 font-medium">
        <Avatar aria-hidden size="sm">
          <AvatarFallback>
            {row.name
              .split(' ')
              .map((part) => part[0])
              .slice(0, 2)
              .join('')}
          </AvatarFallback>
        </Avatar>
        {row.name}
      </span>
    ),
  },
  {
    accessorKey: 'email',
    header: (
      <span className="inline-flex items-center gap-1.5 [&_svg]:size-3.5">
        <EnvelopeIcon aria-hidden weight="duotone" />
        Email
      </span>
    ),
    cell: ({ row }) => (
      <a
        className="text-muted-foreground underline-offset-4 hover:underline"
        href={`mailto:${row.email}`}
      >
        {row.email}
      </a>
    ),
  },
  {
    accessorKey: 'role',
    header: (
      <span className="inline-flex items-center gap-1.5 [&_svg]:size-3.5">
        <IdentificationCardIcon aria-hidden weight="duotone" />
        Role
      </span>
    ),
    cell: ({ row }) => <Badge variant="secondary">{row.role}</Badge>,
  },
  {
    accessorKey: 'status',
    header: (
      <span className="inline-flex items-center gap-1.5 [&_svg]:size-3.5">
        <PulseIcon aria-hidden weight="duotone" />
        Status
      </span>
    ),
    cell: ({ row }) => (
      <Badge variant={statusVariant[row.status]}>{row.status}</Badge>
    ),
  },
  {
    id: 'actions',
    header: <span className="sr-only">Copy email</span>,
    className: 'w-12 px-1.5! py-1!',
    align: 'center',
    cell: ({ row }) => (
      <TooltipWithContent text={`Copy email for ${row.name}`}>
        <CopyButton
          aria-label={`Copy email for ${row.name}`}
          content={row.email}
          size="icon-sm"
          variant="ghost"
        />
      </TooltipWithContent>
    ),
  },
]

const FILTERS: FilterDataTable[] = [
  {
    id: 'status',
    label: 'Status',
    options: [
      { value: 'Active', label: 'Active' },
      { value: 'Invited', label: 'Invited' },
      { value: 'Banned', label: 'Banned' },
    ],
  },
  {
    id: 'role',
    label: 'Role',
    options: [
      { value: 'Admin', label: 'Admin' },
      { value: 'Editor', label: 'Editor' },
      { value: 'Viewer', label: 'Viewer' },
    ],
  },
]

const defaultOrder = { column: 'name', order: 'asc' } as const

const UserDetail = ({ user }: { user: DemoUser }) => (
  <dl className="grid max-w-md grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm leading-relaxed">
    <dt className="text-muted-foreground">Email</dt>
    <dd>{user.email}</dd>
    <dt className="text-muted-foreground">Role</dt>
    <dd>{user.role}</dd>
    <dt className="text-muted-foreground">Status</dt>
    <dd>{user.status}</dd>
  </dl>
)

const Stage = (values: Values) => {
  const [rows, setRows] = useState(() =>
    demoUsers.slice(0, Number(values.rows)),
  )

  return (
    <div className="min-w-0 w-full">
      <DataTable<DemoUser>
        aria-label="Members"
        bulkActions={
          values.bulkActions ? (
            <DeleteBulkAction
              onDelete={(ids) =>
                setRows((current) => current.filter((row) => !ids.has(row.id)))
              }
            />
          ) : undefined
        }
        bulkActionsPlacement={values.bulkActionsPlacement}
        columns={columns}
        customNoResults={
          values.customNoResults
            ? {
                description: 'Invite someone and they show up here.',
                icon: <UsersIcon aria-hidden weight="duotone" />,
                title: 'No members yet',
              }
            : undefined
        }
        expandable={
          values.expandable
            ? { render: (user) => <UserDetail user={user} /> }
            : undefined
        }
        filters={values.filters ? FILTERS : undefined}
        filtersLayout={values.filtersLayout}
        groupBy={values.groupBy ? { key: (user) => user.role } : undefined}
        header={
          values.header ? (
            <>
              <h3 className="flex items-center gap-2 text-base font-medium text-balance">
                <UsersIcon
                  aria-hidden
                  className="text-primary size-5"
                  weight="duotone"
                />
                Members
              </h3>
              <Button
                disabled={rows.length === Number(values.rows)}
                onClick={() => setRows(demoUsers.slice(0, Number(values.rows)))}
                size="sm"
                variant="ghost"
              >
                <ArrowCounterClockwiseIcon aria-hidden />
                Restore rows
              </Button>
            </>
          ) : undefined
        }
        id="docs-users-table"
        order={{
          columns: values.sortable
            ? ['name', 'email', 'role', 'status']
            : undefined,
          defaultOrder,
        }}
        reorderable={
          values.reorderable
            ? {
                getRowLabel: (user) => user.name,
                onReorder: (ids) => {
                  toast.success('Order saved', {
                    description: `New order: ${ids.join(', ')}`,
                  })
                },
              }
            : undefined
        }
        resolve={(params) =>
          resolveLocalTable(rows, params, {
            defaultOrder,
            filters: { role: (row) => row.role, status: (row) => row.status },
            searchIn: (row) => `${row.name} ${row.email}`,
            sortBy: {
              email: (row) => row.email,
              name: (row) => row.name,
              role: (row) => row.role,
              status: (row) => row.status,
            },
          })
        }
        rowOpens={
          values.rowOpens
            ? (user) => toast.info(`Opening ${user.name}`)
            : undefined
        }
        search={values.search}
        searchPlaceholder={values.searchPlaceholder || undefined}
      />
    </div>
  )
}

const LabeledSwitch = ({
  checked,
  disabled,
  id,
  label,
  onChange,
}: {
  checked: boolean
  disabled?: boolean
  id: string
  label: string
  onChange: (checked: boolean) => void
}) => (
  <div className="flex items-center gap-2">
    <Switch
      checked={checked}
      disabled={disabled}
      id={id}
      onCheckedChange={onChange}
    />
    <Label htmlFor={id}>{label}</Label>
  </div>
)

const toggle = (
  key: keyof Values & string,
  label: string,
  disabled?: (v: Values) => boolean,
) => ({
  kind: 'custom' as const,
  render: ({
    id,
    set,
    values,
  }: {
    id: string
    set: (patch: Partial<Values>) => void
    values: Values
  }) => (
    <LabeledSwitch
      checked={Boolean(values[key])}
      disabled={disabled?.(values)}
      id={id}
      label={label}
      onChange={(checked) => set({ [key]: checked })}
    />
  ),
})

export default definePlayground<Values>({
  initial: {
    bulkActions: true,
    bulkActionsPlacement: 'footer',
    customNoResults: false,
    expandable: false,
    filters: true,
    filtersLayout: 'inline',
    groupBy: false,
    header: true,
    reorderable: false,
    rowOpens: false,
    rows: '4',
    search: true,
    searchPlaceholder: 'Search members…',
    sortable: true,
  },
  controls: {
    edges: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <div className="flex items-center gap-2">
          <div className="w-24">
            <PlaygroundSelect
              id={id}
              onChange={(rows) => set({ rows: rows as Values['rows'] })}
              options={ROW_COUNTS}
              value={values.rows}
            />
          </div>
          <span className="text-muted-foreground text-sm">
            sample members, 10 per page
          </span>
        </div>
      ),
    },
    order: toggle('sortable', 'Sort by column headers'),
    rowOpens: toggle('rowOpens', 'Open a row on click', (v) => v.bulkActions),
    header: toggle('header', 'Title and a Restore rows button'),
    customNoResults: toggle('customNoResults', 'Own empty state'),
    search: { kind: 'boolean' },
    searchPlaceholder: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundText
          disabled={!values.search}
          id={id}
          onChange={(searchPlaceholder) => set({ searchPlaceholder })}
          value={values.searchPlaceholder}
        />
      ),
    },
    filters: toggle('filters', 'Status and Role'),
    filtersLayout: { kind: 'select', disabled: (values) => !values.filters },
    bulkActions: toggle('bulkActions', 'Delete selected members'),
    bulkActionsPlacement: {
      kind: 'select',
      disabled: (values) => !values.bulkActions,
    },
    expandable: toggle('expandable', 'A detail panel per member'),
    reorderable: toggle('reorderable', 'Drag handles'),
    groupBy: toggle('groupBy', 'Group by role', (values) => values.reorderable),
  },
  render: (values) => <Stage key={JSON.stringify(values)} {...values} />,
  code: (values) => ({
    name: 'ContentDataTable',
    props: {
      id: 'users-table',
      columns: { expression: 'columns' },
      edges: { expression: 'data.edges' },
      pageInfo: { expression: 'data.pageInfo' },
      order: {
        expression: values.sortable
          ? "{ columns: ['name', 'email', 'role', 'status'], defaultOrder: { column: 'name', order: 'asc' } }"
          : "{ defaultOrder: { column: 'name', order: 'asc' } }",
      },
      rowOpens:
        values.rowOpens && !values.bulkActions
          ? { expression: '(user) => openUser(user.id)' }
          : undefined,
      header: values.header ? { expression: '<MembersHeader />' } : undefined,
      customNoResults: values.customNoResults
        ? {
            expression: `{ title: 'No members yet', icon: <UsersIcon aria-hidden weight="duotone" /> }`,
          }
        : undefined,
      search: values.search,
      searchPlaceholder:
        values.search && values.searchPlaceholder
          ? values.searchPlaceholder
          : undefined,
      filters: values.filters ? { expression: 'filters' } : undefined,
      filtersLayout: values.filters
        ? unlessDefault(values.filtersLayout, 'inline')
        : undefined,
      bulkActions: values.bulkActions
        ? { expression: '<DeleteBulkAction />' }
        : undefined,
      bulkActionsPlacement: values.bulkActions
        ? unlessDefault(values.bulkActionsPlacement, 'floating')
        : undefined,
      expandable: values.expandable
        ? { expression: '{ render: (user) => <UserDetail user={user} /> }' }
        : undefined,
      reorderable: values.reorderable
        ? {
            expression:
              '{ getRowLabel: (user) => user.name, onReorder: saveOrder }',
          }
        : undefined,
      groupBy:
        values.groupBy && !values.reorderable
          ? { expression: '{ key: (user) => user.role }' }
          : undefined,
    },
  }),
  stageClassName: 'p-3 sm:p-6',
})
