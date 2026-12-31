import { useState } from 'react'

import {
  AutomationView,
  type AutomationSettings,
} from '../../../../packages/vitnode/src/views/admin/views/content/automation-view'

/** Interactive preview of the same editor used by a saved Blog article. */
export default function AutomationExample() {
  const [data, setData] = useState<AutomationSettings>({
    actions: [{ key: 'expire', label: 'Unpublish' }],
    generation: 'initial',
    rule: {
      action: 'expire',
      trigger: 'idle',
      days: 30,
      lastRunAt: null,
      dueAt: '2027-01-30T09:00:00Z',
    },
  })
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-5 p-5 sm:p-10">
      <p className="text-muted-foreground text-sm">Blog / Edit article</p>
      <h1 className="text-2xl font-semibold">Community event registration</h1>
      <AutomationView
        key={data.generation ?? 'new'}
        data={data}
        busy={false}
        locale="en"
        onSave={(rule) =>
          setData({
            actions: data.actions,
            generation: rule ? String(Date.now()) : null,
            rule: rule
              ? {
                  ...rule,
                  lastRunAt: null,
                  dueAt: new Date(
                    Date.now() + rule.days * 86_400_000,
                  ).toISOString(),
                }
              : null,
          })
        }
      />
    </main>
  )
}
