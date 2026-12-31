import React from 'react'
import {
  contentPresets,
  type ContentPresetName,
} from '../../../../packages/api/src/content/presets'
export default function PresetExample() {
  const [name, setName] = React.useState<ContentPresetName>('question')
  const [allow, setAllow] = React.useState(false)
  const spec = contentPresets[name]
  const command = [
    'vitnode g resource',
    name === 'knowledge-base' ? 'guides' : name + 's',
    '--preset',
    name,
    allow ? '--public' : '',
    '--with-ui --with-tests --with-demo --dry-run',
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <main className="mx-auto max-w-2xl space-y-5 p-4">
      <p className="text-muted-foreground text-sm">
        Developer tools · Content Engine
      </p>
      <h1 className="text-3xl font-semibold tracking-tight">
        Start a content type
      </h1>
      <label className="flex flex-col gap-2">
        Preset
        <select
          className="rounded-lg border p-3"
          value={name}
          onChange={(event) => {
            setName(event.target.value as ContentPresetName)
            setAllow(false)
          }}
        >
          {Object.keys(contentPresets).map((key) => (
            <option key={key} value={key}>
              {key}
            </option>
          ))}
        </select>
      </label>
      <ul className="divide-y border-y">
        {spec.fields.split(',').map((field) => {
          const [key, type] = field.split(':')
          return (
            <li key={key} className="flex justify-between py-3">
              <strong>{key}</strong>
              <code>{type}</code>
            </li>
          )
        })}
      </ul>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          disabled={name === 'ticket'}
          checked={allow}
          onChange={(e) => setAllow(e.target.checked)}
        />{' '}
        Allow public reads after publication
      </label>
      <pre className="bg-muted rounded-xl p-4 text-sm whitespace-pre-wrap">
        {command}
      </pre>
      <p className="text-muted-foreground text-sm">
        Run inside a plugin to preview the files. No database changes.
      </p>
    </main>
  )
}
