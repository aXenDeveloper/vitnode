import { PencilIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@vitnode/core/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@vitnode/core/components/ui/card'
import { Label } from '@vitnode/core/components/ui/label'
import { Switch } from '@vitnode/core/components/ui/switch'

import { definePlayground, PlaygroundText, unlessDefault } from '../shell'

const PARTS = [
  ['headerBorder', 'Header border'],
  ['action', 'CardAction'],
  ['footer', 'CardFooter'],
] as const

interface Values extends Record<string, unknown> {
  action: boolean
  content: string
  description: string
  footer: boolean
  headerBorder: boolean
  size: 'default' | 'sm'
  title: string
}

export default definePlayground<Values>({
  initial: {
    action: false,
    content: 'A roundup of the top threads.',
    description: 'Sent every Monday at 9:00',
    footer: true,
    headerBorder: false,
    size: 'default',
    title: 'Weekly digest',
  },
  presets: [
    { label: 'default', values: { size: 'default' } },
    { label: 'sm', values: { size: 'sm' } },
  ],
  controls: {
    size: { kind: 'select' },
    children: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <div className="flex flex-col gap-2">
          <PlaygroundText
            id={id}
            onChange={(title) => set({ title })}
            placeholder="CardTitle"
            value={values.title}
          />
          <PlaygroundText
            id={`${id}-description`}
            onChange={(description) => set({ description })}
            placeholder="CardDescription"
            value={values.description}
          />
          <PlaygroundText
            id={`${id}-content`}
            onChange={(content) => set({ content })}
            placeholder="CardContent"
            value={values.content}
          />
          <div className="flex flex-wrap gap-x-4 gap-y-2 pt-1">
            {PARTS.map(([key, label]) => (
              <Label htmlFor={`${id}-${key}`} key={key}>
                <Switch
                  checked={values[key]}
                  id={`${id}-${key}`}
                  onCheckedChange={(checked) => set({ [key]: checked })}
                />
                {label}
              </Label>
            ))}
          </div>
        </div>
      ),
    },
  },
  render: (values) => (
    <Card className="w-xs" size={values.size}>
      <CardHeader className={values.headerBorder ? 'border-b' : undefined}>
        <CardTitle>{values.title || 'Card'}</CardTitle>
        {values.description ? (
          <CardDescription>{values.description}</CardDescription>
        ) : null}
        {values.action ? (
          <CardAction>
            <Button size="sm" variant="outline">
              <PencilIcon aria-hidden weight="duotone" />
              Edit
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      {values.content ? <CardContent>{values.content}</CardContent> : null}
      {values.footer ? (
        <CardFooter>
          <Button variant="outline">Preview email</Button>
        </CardFooter>
      ) : null}
    </Card>
  ),
  code: (values) => ({
    name: 'Card',
    props: { size: unlessDefault(values.size, 'default') },
    children: [
      {
        name: 'CardHeader',
        props: { className: values.headerBorder ? 'border-b' : undefined },
        children: [
          { name: 'CardTitle', children: [values.title || 'Card'] },
          values.description
            ? { name: 'CardDescription', children: [values.description] }
            : null,
          values.action && {
            name: 'CardAction',
            children: [
              {
                name: 'Button',
                props: { size: 'sm', variant: 'outline' },
                children: [
                  {
                    name: 'PencilIcon',
                    props: { 'aria-hidden': true, weight: 'duotone' },
                  },
                  'Edit',
                ],
              },
            ],
          },
        ],
      },
      values.content
        ? { name: 'CardContent', children: [values.content] }
        : null,
      values.footer && {
        name: 'CardFooter',
        children: [
          {
            name: 'Button',
            props: { variant: 'outline' },
            children: ['Preview email'],
          },
        ],
      },
    ],
  }),
})
