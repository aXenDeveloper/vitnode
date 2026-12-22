import {
  BookOpenIcon,
  RobotIcon,
  SparkleIcon,
  TranslateIcon,
} from '@phosphor-icons/react/ssr'
import { Badge } from '@vitnode/core/components/ui/badge'
import { Button } from '@vitnode/core/components/ui/button'
import {
  Frame,
  FrameAction,
  FrameDescription,
  FrameFooter,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from '@vitnode/core/components/ui/frame'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from '@vitnode/core/components/ui/item'
import { Switch } from '@vitnode/core/components/ui/switch'

import type { JsxNode } from '../jsx-code'

import { definePlayground } from '../shell'

const ROWS = [
  {
    badge: 'Smart',
    badgeVariant: 'outline',
    checked: true,
    description: 'Find content by meaning, not exact wording.',
    icon: RobotIcon,
    iconName: 'RobotIcon',
    title: 'Semantic search',
  },
  {
    badge: 'Beta',
    badgeVariant: 'warning',
    checked: false,
    description: 'Surface patterns and highlights from your community.',
    icon: SparkleIcon,
    iconName: 'SparkleIcon',
    title: 'Insights',
  },
  {
    badge: 'New',
    badgeVariant: 'success',
    checked: true,
    description: 'Translate new posts into every language your site offers.',
    icon: TranslateIcon,
    iconName: 'TranslateIcon',
    title: 'Auto-translate',
  },
] as const

interface Values extends Record<string, unknown> {
  FrameAction: 'Explore AI features' | 'none'
  FrameDescription: string
  FrameFooter: string
  FramePanel: '1 row' | '2 rows' | '3 rows'
  FrameTitle: string
}

const rowsOf = (values: Values) =>
  ROWS.slice(0, Number.parseInt(values.FramePanel))

export default definePlayground<Values>({
  initial: {
    FrameAction: 'none',
    FrameDescription: '',
    FrameFooter: '',
    FramePanel: '2 rows',
    FrameTitle: 'AI features',
  },
  controls: {
    FrameTitle: { kind: 'text' },
    FrameDescription: { kind: 'text' },
    FrameAction: { kind: 'select', options: ['none', 'Explore AI features'] },
    FramePanel: { kind: 'select', options: ['1 row', '2 rows', '3 rows'] },
    FrameFooter: { kind: 'text' },
  },
  stageClassName: '*:w-full *:max-w-lg',
  render: (values) => (
    <Frame>
      <FrameHeader>
        <FrameTitle render={<h3 />}>
          {values.FrameTitle || 'AI features'}
        </FrameTitle>
        {values.FrameDescription ? (
          <FrameDescription>{values.FrameDescription}</FrameDescription>
        ) : null}
        {values.FrameAction === 'none' ? null : (
          <FrameAction>
            <Button size="sm" variant="ghost">
              <BookOpenIcon aria-hidden weight="duotone" />
              Explore AI features
            </Button>
          </FrameAction>
        )}
      </FrameHeader>
      <FramePanel>
        {rowsOf(values).map((row) => (
          <Item key={row.title}>
            <ItemMedia aria-hidden variant="tile">
              <row.icon />
            </ItemMedia>
            <ItemContent>
              <ItemTitle>
                {row.title}{' '}
                <Badge variant={row.badgeVariant}>{row.badge}</Badge>
              </ItemTitle>
              <ItemDescription>{row.description}</ItemDescription>
            </ItemContent>
            <ItemActions>
              <Switch aria-label={row.title} defaultChecked={row.checked} />
            </ItemActions>
          </Item>
        ))}
      </FramePanel>
      {values.FrameFooter ? (
        <FrameFooter>{values.FrameFooter}</FrameFooter>
      ) : null}
    </Frame>
  ),
  code: (values) => {
    const header: JsxNode = {
      name: 'FrameHeader',
      children: [
        {
          name: 'FrameTitle',
          props: { render: { expression: '<h3 />' } },
          children: [values.FrameTitle || 'AI features'],
        },
        values.FrameDescription
          ? { name: 'FrameDescription', children: [values.FrameDescription] }
          : null,
        values.FrameAction === 'none'
          ? null
          : {
              name: 'FrameAction',
              children: [
                {
                  name: 'Button',
                  props: { size: 'sm', variant: 'ghost' },
                  children: [
                    {
                      name: 'BookOpenIcon',
                      props: { 'aria-hidden': true, weight: 'duotone' },
                    },
                    'Explore AI features',
                  ],
                },
              ],
            },
      ],
    }
    const rows: JsxNode[] = rowsOf(values).map((row) => ({
      name: 'Item',
      children: [
        {
          name: 'ItemMedia',
          props: { 'aria-hidden': true, variant: 'tile' },
          children: [
            {
              name: row.iconName,
              props: { 'aria-hidden': true, weight: 'duotone' },
            },
          ],
        },
        {
          name: 'ItemContent',
          children: [
            {
              name: 'ItemTitle',
              children: [
                `${row.title} `,
                {
                  name: 'Badge',
                  props: { variant: row.badgeVariant },
                  children: [row.badge],
                },
              ],
            },
            { name: 'ItemDescription', children: [row.description] },
          ],
        },
        {
          name: 'ItemActions',
          children: [
            {
              name: 'Switch',
              props: { 'aria-label': row.title, defaultChecked: row.checked },
            },
          ],
        },
      ],
    }))

    return {
      name: 'Frame',
      children: [
        header,
        { name: 'FramePanel', children: rows },
        values.FrameFooter
          ? { name: 'FrameFooter', children: [values.FrameFooter] }
          : null,
      ],
    }
  },
})
