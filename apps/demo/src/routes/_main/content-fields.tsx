import { createFileRoute } from '@tanstack/react-router'
import { useLocale } from 'use-intl'

import Example from '@/examples/content-fields'

export const Route = createFileRoute('/_main/content-fields')({
  component: Demo,
})

function Demo() {
  return <Example pl={useLocale() === 'pl'} />
}
