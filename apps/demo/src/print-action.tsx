export default function PrintAction({ title }: { title?: string }) {
  return (
    <aside className="bg-card flex flex-wrap items-center justify-between gap-4 rounded-xl border p-5">
      <div className="min-w-0 flex-1">
        <p className="text-muted-foreground text-sm">PDF</p>
        <p className="font-medium">{title}</p>
      </div>
      <button
        type="button"
        className="bg-primary text-primary-foreground rounded-lg px-4 py-2 print:hidden"
        aria-label="Print / Drukuj"
        onClick={() => window.print()}
      >
        PDF
      </button>
    </aside>
  )
}
