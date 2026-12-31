import { lazy } from 'react'

export const articleTools = {
  id: 'reader-tools',
  targets: ['blog.post'],
  slots: {
    afterContent: lazy(async () => await import('./print-action')),
  },
}
