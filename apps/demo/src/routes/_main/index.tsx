import { createFileRoute } from '@tanstack/react-router'

import { DemoHome } from '@/home/home'

export const Route = createFileRoute('/_main/')({
  component: DemoHome,
})
