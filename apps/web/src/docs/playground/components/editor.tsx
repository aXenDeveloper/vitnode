import { AutoForm } from '@vitnode/core/components/form/auto-form'
import { AutoFormEditor } from '@vitnode/core/components/form/fields/editor'
import { z } from 'zod'

import { definePlayground, PlaygroundSelect } from '../shell'

type Content = '""' | 'meetup draft'

interface Values extends Record<string, unknown> {
  collapsed: boolean
  description: string
  disableScroll: boolean
  label: string
  placeholder: string
  value: Content
}

const DRAFT = [
  '<h3>Community meetup: Kraków</h3>',
  '<p>We are meeting on <strong>18 October</strong> at the old tram depot. Bring a laptop and your favourite plugin idea.</p>',
  '<div data-panel="info"><p>Type <code>/</code> for blocks or <code>:</code> for emoji.</p></div>',
  '<ul data-type="taskList">',
  '<li data-type="taskItem" data-checked="true"><p>Book the venue</p></li>',
  '<li data-type="taskItem" data-checked="false"><p>Order pizza for 40 people</p></li>',
  '</ul>',
].join('')

const SCHEMAS: Record<
  Content,
  z.ZodObject<{ content: z.ZodDefault<z.ZodString> }>
> = {
  '""': z.object({
    content: z.string().min(1, 'Write something first').default(''),
  }),
  'meetup draft': z.object({
    content: z.string().min(1, 'Write something first').default(DRAFT),
  }),
}

export default definePlayground<Values>({
  initial: {
    collapsed: false,
    description: 'Press Ctrl/⌘ + Enter to publish.',
    disableScroll: false,
    label: 'Announcement',
    placeholder: '',
    value: 'meetup draft',
  },
  stageClassName: 'items-start',
  controls: {
    label: { kind: 'text' },
    description: { kind: 'text' },
    value: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={(value) => set({ value: value as Content })}
          options={Object.keys(SCHEMAS)}
          value={values.value}
        />
      ),
    },
    placeholder: { kind: 'text', placeholder: 'Write something…' },
    disableScroll: { kind: 'boolean' },
    collapsed: { kind: 'boolean' },
  },
  render: (values) => (
    <AutoForm
      className="w-full"
      disableBeforeUnload
      fields={[
        {
          id: 'content',
          component: (props) => (
            <AutoFormEditor
              {...props}
              collapsed={values.collapsed}
              description={values.description || undefined}
              disableScroll={values.disableScroll}
              label={values.label || undefined}
              placeholder={values.placeholder || undefined}
            />
          ),
        },
      ]}
      formSchema={SCHEMAS[values.value]}
      // The editor reads its content and `collapsed` only when it mounts.
      key={`${values.value}-${values.collapsed}`}
      layout={(rendered) => <>{rendered.content}</>}
    />
  ),
  code: (values) => ({
    name: 'AutoFormEditor',
    props: {
      '{...props}': true,
      label: values.label || undefined,
      description: values.description || undefined,
      placeholder: values.placeholder || undefined,
      disableScroll: values.disableScroll,
      collapsed: values.collapsed,
    },
  }),
})
