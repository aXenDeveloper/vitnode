import { Input } from '@vitnode/core/components/ui/input'
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@vitnode/core/components/ui/pagination'
import { SlidingNumber } from '@vitnode/core/components/ui/sliding-number'
import React from 'react'

import type { JsxNode, JsxValue } from '../jsx-code'

import {
  definePlayground,
  type PlaygroundControlContext,
  unlessDefault,
} from '../shell'
import { PlaygroundTextFields } from '../text-fields'

interface Values extends Record<string, unknown> {
  ellipsis: boolean
  nextText: string
  page: number
  previousText: string
  size:
    | 'default'
    | 'icon'
    | 'icon-lg'
    | 'icon-sm'
    | 'icon-xs'
    | 'lg'
    | 'sm'
    | 'xs'
  total: number
}

type PageSlot = 'ellipsis-end' | 'ellipsis-start' | number

const MAX_PAGES = 50

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, step) => from + step)

const pageWindow = (current: number, total: number): PageSlot[] => {
  if (total <= 5) return range(1, total)
  if (current <= 3) return [1, 2, 3, 'ellipsis-end', total]
  if (current >= total - 2) {
    return [1, 'ellipsis-start', ...range(total - 2, total)]
  }

  return [1, 'ellipsis-start', current, 'ellipsis-end', total]
}

const clamp = (value: number, max: number) =>
  Math.min(Math.max(Math.round(value), 1), max)

/** The current page, never past the last one. */
const pageOf = (values: Values) => clamp(values.page, values.total)

const slotsOf = (values: Values) =>
  values.ellipsis
    ? pageWindow(pageOf(values), values.total)
    : range(1, values.total)

const PageControl = ({
  context: { id, set, values },
  field,
}: {
  context: PlaygroundControlContext<Values>
  field: 'page' | 'total'
}) => {
  return (
    <Input
      className="max-w-32 tabular-nums"
      id={id}
      inputMode="numeric"
      max={field === 'page' ? values.total : MAX_PAGES}
      min={1}
      onChange={(event) => {
        const next = event.target.valueAsNumber
        if (Number.isNaN(next)) return
        if (field === 'page') {
          set({ page: clamp(next, values.total) })
          return
        }
        const total = clamp(next, MAX_PAGES)
        set({ page: clamp(values.page, total), total })
      }}
      type="number"
      value={field === 'page' ? pageOf(values) : values.total}
    />
  )
}

/** Props that disable an end link on the first or last page. */
const stepProps = (target: number, enabled: boolean) =>
  enabled
    ? { href: `?page=${target}` }
    : {
        'aria-disabled': true as const,
        className: 'pointer-events-none',
        role: 'link',
      }

const goTo =
  (set: (patch: Partial<Values>) => void, page: number) =>
  (event: React.MouseEvent) => {
    event.preventDefault()
    set({ page })
  }

export default definePlayground<Values>({
  initial: {
    ellipsis: true,
    nextText: '',
    page: 2,
    previousText: '',
    size: 'icon-sm',
    total: 12,
  },
  controls: {
    page: {
      kind: 'custom',
      render: (context) => <PageControl context={context} field="page" />,
    },
    total: {
      kind: 'custom',
      render: (context) => <PageControl context={context} field="total" />,
    },
    ellipsis: { kind: 'boolean' },
    size: { kind: 'select' },
    text: {
      kind: 'custom',
      render: (context) => (
        <PlaygroundTextFields
          context={context}
          fields={[
            { key: 'previousText', label: 'Previous', placeholder: 'Previous' },
            { key: 'nextText', label: 'Next', placeholder: 'Next' },
          ]}
        />
      ),
    },
  },
  render: (values, set) => {
    const page = pageOf(values)
    const step = (target: number, enabled: boolean) =>
      enabled
        ? { ...stepProps(target, true), onClick: goTo(set, target) }
        : stepProps(target, false)

    return (
      <Pagination>
        <PaginationContent className="flex-wrap justify-center">
          <PaginationItem>
            <PaginationPrevious
              {...step(page - 1, page > 1)}
              text={values.previousText || undefined}
            />
          </PaginationItem>
          <PaginationItem className="sm:hidden">
            <span className="text-muted-foreground px-2 text-sm tabular-nums">
              Page <SlidingNumber value={page} /> of{' '}
              <SlidingNumber value={values.total} />
            </span>
          </PaginationItem>
          {slotsOf(values).map((slot, index) => (
            <PaginationItem
              className="hidden sm:block"
              key={values.ellipsis && index === 2 ? 'middle' : slot}
            >
              {typeof slot === 'number' ? (
                <PaginationLink
                  href={`?page=${slot}`}
                  isActive={slot === page}
                  onClick={goTo(set, slot)}
                  size={values.size}
                >
                  {values.ellipsis && index === 2 ? (
                    <SlidingNumber value={slot} />
                  ) : (
                    slot
                  )}
                </PaginationLink>
              ) : (
                <PaginationEllipsis />
              )}
            </PaginationItem>
          ))}
          <PaginationItem>
            <PaginationNext
              {...step(page + 1, page < values.total)}
              text={values.nextText || undefined}
            />
          </PaginationItem>
        </PaginationContent>
      </Pagination>
    )
  },
  code: (values) => {
    const page = pageOf(values)
    const item = (
      child: JsxNode,
      props?: Record<string, JsxValue>,
    ): JsxNode => ({ name: 'PaginationItem', props, children: [child] })
    const end = (
      name: string,
      target: number,
      enabled: boolean,
      text: string,
    ): JsxNode => ({
      name,
      props: { ...stepProps(target, enabled), text: text || undefined },
    })

    return {
      name: 'Pagination',
      children: [
        {
          name: 'PaginationContent',
          children: [
            item(
              end(
                'PaginationPrevious',
                page - 1,
                page > 1,
                values.previousText,
              ),
            ),
            item(
              {
                name: 'span',
                props: { className: 'text-muted-foreground px-2 text-sm' },
                children: [`Page ${page} of ${values.total}`],
              },
              { className: 'sm:hidden' },
            ),
            ...slotsOf(values).map((slot) =>
              item(
                typeof slot === 'number'
                  ? {
                      name: 'PaginationLink',
                      props: {
                        href: `?page=${slot}`,
                        isActive: slot === page,
                        size: unlessDefault(values.size, 'icon-sm'),
                      },
                      children: [String(slot)],
                    }
                  : { name: 'PaginationEllipsis' },
                { className: 'hidden sm:block' },
              ),
            ),
            item(
              end(
                'PaginationNext',
                page + 1,
                page < values.total,
                values.nextText,
              ),
            ),
          ],
        },
      ],
    }
  },
})
