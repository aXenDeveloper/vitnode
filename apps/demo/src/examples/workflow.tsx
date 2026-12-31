import { useState } from 'react'

import {
  advanceWorkflow,
  workflowActions,
  type WorkflowPosition,
} from '../../../../packages/api/src/content/workflow'
import { WorkflowView } from '../../../../packages/vitnode/src/views/admin/views/content/workflow-view'

const workflow = {
  assignments: true,
  initial: 'writing',
  states: {
    writing: { label: 'Writing' },
    review: { label: 'In review' },
    approved: { label: 'Approved' },
  },
  transitions: {
    submit: { from: ['writing'], to: 'review', label: 'Request review' },
    revise: {
      from: ['review', 'approved'],
      to: 'writing',
      label: 'Request edits',
    },
    approve: {
      from: ['review'],
      to: 'approved',
      permission: 'can_publish',
      label: 'Approve article',
    },
  },
} as const

const initialPosition: WorkflowPosition = {
  state: 'review',
  version: 2,
  assigneeId: 7,
}

/** Local walkthrough of the same view and state transitions used by the article editor. */
export default function WorkflowExample() {
  const [current, setCurrent] = useState({
    position: initialPosition,
    history: [
      {
        actor: 'Alex Morgan',
        action: 'submit',
        state: 'review',
        at: '2026-10-10T12:55:00Z',
        version: 2,
      },
      {
        actor: 'Alex Morgan',
        action: 'claim',
        state: 'writing',
        at: '2026-10-10T09:10:00Z',
        version: 1,
      },
    ],
  })
  const { position, history } = current
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-5 p-5 sm:p-10">
      <p className="text-muted-foreground text-sm">Blog / Edit article</p>
      <h1 className="text-2xl font-semibold">
        A first look at community moderation
      </h1>
      <WorkflowView
        workflow={workflow}
        locale="en"
        busy={false}
        data={{
          ...position,
          history,
          assignee: position.assigneeId ? 'Alex Morgan' : null,
          actions: workflowActions(workflow, position, 7, true),
        }}
        onAction={(action) => {
          const next = advanceWorkflow(workflow, position, 7, true, {
            action,
            version: position.version,
          })
          if (typeof next === 'string') return
          setCurrent({
            position: next,
            history: [
              {
                actor: 'Alex Morgan',
                action,
                state: next.state,
                version: next.version,
                at: new Date().toISOString(),
              },
              ...history,
            ],
          })
        }}
      />
    </main>
  )
}
