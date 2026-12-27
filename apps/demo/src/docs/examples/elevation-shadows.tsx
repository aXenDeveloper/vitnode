const SHADOWS = [
  { className: 'shadow-xs', usage: 'Inputs, cards' },
  { className: 'shadow-lg', usage: 'Menus, popovers' },
  { className: 'shadow-xl', usage: 'Dialogs' },
] as const

export default function ElevationShadows() {
  return (
    <ul className="bg-background m-0 flex w-full list-none flex-wrap gap-4 rounded-lg border p-4 sm:gap-6 sm:p-6">
      {SHADOWS.map((shadow) => (
        <li
          className={`bg-card text-card-foreground m-0 ring-border flex min-h-24 grow basis-36 flex-col justify-end gap-1 rounded-lg p-3 ring-1 ${shadow.className}`}
          key={shadow.className}
        >
          <span className="font-mono text-xs">{shadow.className}</span>
          <span className="text-muted-foreground text-xs leading-relaxed text-pretty">
            {shadow.usage}
          </span>
        </li>
      ))}
    </ul>
  )
}
