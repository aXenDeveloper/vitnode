import { createFileRoute } from '@tanstack/react-router'

import { docsRoutes } from '@/docs/routes'

export const Route = createFileRoute('/_docs/docs/')(docsRoutes.index)
