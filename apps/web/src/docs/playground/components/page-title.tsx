import { DownloadIcon, PlusIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@vitnode/core/components/ui/button'
import { PageTitle } from '@vitnode/core/components/ui/page-title'

import type { JsxNode } from '../jsx-code'

import { definePlayground, PlaygroundSelect } from '../shell'

const ACTIONS = ['none', 'one action', 'two actions'] as const

interface Values extends Record<string, unknown> {
  back: string
  children: (typeof ACTIONS)[number]
  desc: string
  h1: string
  h2: string
  subtitle: string
}

const exportButton: JsxNode = {
  name: 'Button',
  props: { variant: 'outline' },
  children: [
    { name: 'DownloadIcon', props: { 'aria-hidden': true, weight: 'duotone' } },
    'Export',
  ],
}

const createButton: JsxNode = {
  name: 'Button',
  children: [
    { name: 'PlusIcon', props: { 'aria-hidden': true, weight: 'duotone' } },
    'Create role',
  ],
}

export default definePlayground<Values>({
  initial: {
    back: '',
    children: 'one action',
    desc: 'Group users and decide what each group can do.',
    h1: '',
    h2: 'Roles',
    subtitle: '',
  },
  controls: {
    h1: {
      kind: 'text',
      placeholder: 'Clear h2 first',
      disabled: (values) => Boolean(values.h2),
    },
    h2: {
      kind: 'text',
      placeholder: 'Clear h1 first',
      disabled: (values) => Boolean(values.h1),
    },
    subtitle: { kind: 'text', placeholder: 'Settings' },
    desc: { kind: 'text' },
    back: { kind: 'text', placeholder: 'Back to users' },
    children: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={(children) =>
            set({ children: children as Values['children'] })
          }
          options={ACTIONS}
          value={values.children}
        />
      ),
    },
  },
  render: (values) => {
    const heading = values.h1
      ? { h1: values.h1 }
      : { h2: values.h2 || 'Page title' }

    return (
      <PageTitle
        back={
          values.back ? { href: '/docs/ui', label: values.back } : undefined
        }
        className="mb-0 w-full"
        desc={values.desc || undefined}
        subtitle={values.subtitle || undefined}
        {...heading}
      >
        {values.children === 'two actions' ? (
          <Button variant="outline">
            <DownloadIcon aria-hidden weight="duotone" />
            Export
          </Button>
        ) : null}
        {values.children === 'none' ? null : (
          <Button>
            <PlusIcon aria-hidden weight="duotone" />
            Create role
          </Button>
        )}
      </PageTitle>
    )
  },
  code: (values) => ({
    name: 'PageTitle',
    props: {
      back: values.back
        ? {
            expression: `{ href: '/admin/core/users', label: ${JSON.stringify(values.back)} }`,
          }
        : undefined,
      desc: values.desc || undefined,
      h1: values.h1 || undefined,
      h2: values.h1 ? undefined : values.h2 || 'Page title',
      subtitle: values.subtitle || undefined,
    },
    children: [
      values.children === 'two actions' && exportButton,
      values.children !== 'none' && createButton,
    ],
  }),
})
