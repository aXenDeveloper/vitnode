import { SidebarSimpleIcon } from '@phosphor-icons/react/ssr'
import { Label } from '@vitnode/core/components/ui/label'
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '@vitnode/core/components/ui/resizable'
import { Switch } from '@vitnode/core/components/ui/switch'

import type { JsxNode } from '../jsx-code'

import { definePlayground, unlessDefault } from '../shell'

interface Values extends Record<string, unknown> {
  collapsible: boolean
  disabled: boolean
  nested: boolean
  orientation: 'horizontal' | 'vertical'
  withHandle: boolean
}

const OPTIONS = [
  ['withHandle', 'ResizableHandle withHandle'],
  ['collapsible', 'ResizablePanel collapsible'],
  ['nested', 'Nested ResizablePanelGroup'],
] as const

const firstPanelProps = (values: Values) => ({
  collapsedSize: values.collapsible ? '8%' : undefined,
  collapsible: values.collapsible,
  defaultSize: '35%',
  minSize: values.collapsible ? '25%' : '20%',
})

const Content = ({ collapsible }: { collapsible: boolean }) => (
  <div className="flex h-full flex-col items-center justify-center gap-1 p-4 text-center">
    <span className="text-sm font-medium">Content</span>
    {collapsible ? (
      <span className="text-muted-foreground text-xs text-pretty">
        Drag the sidebar below 25% and it snaps shut.
      </span>
    ) : null}
  </div>
)

const nestedCode = (values: Values): JsxNode[] => [
  {
    name: 'ResizablePanelGroup',
    props: {
      orientation: values.orientation === 'horizontal' ? 'vertical' : undefined,
    },
    children: [
      {
        name: 'ResizablePanel',
        props: { defaultSize: '60%', minSize: '25%' },
        children: ['Content'],
      },
      { name: 'ResizableHandle', props: { withHandle: values.withHandle } },
      {
        name: 'ResizablePanel',
        props: { minSize: '20%' },
        children: ['Terminal'],
      },
    ],
  },
]

export default definePlayground<Values>({
  initial: {
    collapsible: false,
    disabled: false,
    nested: true,
    orientation: 'horizontal',
    withHandle: true,
  },
  controls: {
    orientation: { kind: 'select' },
    disabled: { kind: 'boolean' },
    children: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <div className="flex flex-col gap-2">
          {OPTIONS.map(([key, label]) => (
            <div className="flex items-center gap-2" key={key}>
              <Switch
                checked={values[key]}
                id={`${id}-${key}`}
                onCheckedChange={(checked) => set({ [key]: checked })}
              />
              <Label className="font-mono" htmlFor={`${id}-${key}`}>
                {label}
              </Label>
            </div>
          ))}
        </div>
      ),
    },
  },
  render: (values) => (
    <div className="h-64 w-full max-w-md">
      <ResizablePanelGroup
        className="bg-background text-foreground rounded-lg border"
        disabled={values.disabled}
        // Panels measure their group once, so a new shape needs a fresh group.
        key={`${values.orientation}-${values.collapsible}-${values.nested}`}
        orientation={values.orientation}
      >
        <ResizablePanel {...firstPanelProps(values)}>
          <div className="bg-muted/50 @container flex h-full items-center justify-center gap-2 overflow-hidden p-2">
            <SidebarSimpleIcon
              aria-hidden
              className="size-4 shrink-0"
              weight="duotone"
            />
            <span className="hidden text-sm font-medium @[5rem]:inline">
              Sidebar
            </span>
          </div>
        </ResizablePanel>
        <ResizableHandle withHandle={values.withHandle} />
        <ResizablePanel minSize="30%">
          {values.nested ? (
            <ResizablePanelGroup
              orientation={
                values.orientation === 'horizontal' ? 'vertical' : 'horizontal'
              }
            >
              <ResizablePanel defaultSize="60%" minSize="25%">
                <Content collapsible={values.collapsible} />
              </ResizablePanel>
              <ResizableHandle withHandle={values.withHandle} />
              <ResizablePanel minSize="20%">
                <div className="bg-muted/50 flex h-full items-center justify-center p-4">
                  <span className="text-muted-foreground text-sm font-medium">
                    Terminal
                  </span>
                </div>
              </ResizablePanel>
            </ResizablePanelGroup>
          ) : (
            <Content collapsible={values.collapsible} />
          )}
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  ),
  code: (values): JsxNode => {
    const first = firstPanelProps(values)

    return {
      name: 'div',
      props: { className: 'h-64' },
      children: [
        {
          name: 'ResizablePanelGroup',
          props: {
            className: 'rounded-lg border',
            disabled: values.disabled,
            orientation: unlessDefault(values.orientation, 'horizontal'),
          },
          children: [
            {
              name: 'ResizablePanel',
              props: {
                collapsedSize: first.collapsedSize,
                collapsible: first.collapsible,
                defaultSize: first.defaultSize,
                minSize: first.minSize,
              },
              children: ['Sidebar'],
            },
            {
              name: 'ResizableHandle',
              props: { withHandle: values.withHandle },
            },
            {
              name: 'ResizablePanel',
              props: { minSize: '30%' },
              children: values.nested ? nestedCode(values) : ['Content'],
            },
          ],
        },
      ],
    }
  },
})
