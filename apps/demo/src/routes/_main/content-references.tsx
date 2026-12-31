import { createFileRoute } from '@tanstack/react-router'
import { useLocale } from 'use-intl'

import Example from '@/examples/content-references'

export const Route = createFileRoute('/_main/content-references')({
  component: Demo,
})

function Demo() {
  return <Example pl={useLocale() === 'pl'} />
}
