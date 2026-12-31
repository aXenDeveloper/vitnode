import React from 'react'

import { queryContentReferences } from '../../../../packages/api/src/content/reference-query'

const records = [
  {
    targetType: 'blog.post',
    targetKey: '12',
    title: 'Release notes for version 2.0',
    replies: 14,
  },
  {
    targetType: 'forum.topic',
    targetKey: '86',
    title: 'Upgrading an existing community',
    replies: 37,
  },
  {
    targetType: 'forum.topic',
    targetKey: '183',
    title: 'Migration checklist',
    replies: 8,
  },
  {
    targetType: 'blog.post',
    targetKey: '35',
    title: 'Deploying on your own server',
    replies: 19,
  },
]

/** Interactive fixture using the same query helper as a reference picker. */
export default function ReferenceExample({
  pl = false,
}: { pl?: boolean } = {}) {
  const [search, setSearch] = React.useState('')
  const [selected, setSelected] = React.useState(['12', '86'])
  const [filter, setFilter] = React.useState('all')
  const rows = queryContentReferences(
    records.filter((row) =>
      row.title.toLowerCase().includes(search.toLowerCase()),
    ),
    ['targetType', 'replies'],
    {
      where:
        filter === 'all' ? undefined : { field: 'targetType', in: [filter] },
      order: { by: 'replies', direction: 'desc' },
    },
  )
  const linked = selected.flatMap((id) =>
    records.filter((row) => row.targetKey === id),
  )
  return (
    <main
      style={{
        fontFamily: 'system-ui, sans-serif',
        margin: '30px auto',
        maxWidth: 850,
        padding: '0 18px',
        lineHeight: 1.5,
      }}
    >
      <a href="/" style={{ color: 'inherit' }}>
        {pl ? '← Strona główna' : '← Home'}
      </a>
      <h1 style={{ fontSize: 28, lineHeight: 1.2 }}>
        {pl ? 'Powiązane treści' : 'Related content'}
      </h1>
      <p>
        {pl
          ? 'Wyszukaj artykuły i tematy, aby połączyć je z poradnikiem.'
          : 'Find articles and discussions to link to your installation guide.'}
      </p>
      <section
        style={{
          display: 'grid',
          gridTemplateColumns:
            'repeat(auto-fit, minmax(min(300px, 100%), 1fr))',
          gap: 20,
        }}
      >
        <div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              aria-label={pl ? 'Szukaj' : 'Search'}
              type="search"
              value={search}
              placeholder={pl ? 'Szukaj…' : 'Search…'}
              onChange={(event) => setSearch(event.target.value)}
              style={{
                width: '100%',
                minWidth: 0,
                border: '1px solid #94a3b8',
                padding: 10,
                borderRadius: 10,
                fontSize: 16,
              }}
            />
            <select
              aria-label={pl ? 'Typ' : 'Type'}
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              style={{
                padding: 8,
                border: '1px solid #94a3b8',
                borderRadius: 10,
                fontSize: 16,
              }}
            >
              <option value="all">{pl ? 'Wszystkie' : 'All types'}</option>
              <option value="blog.post">Blog</option>
              <option value="forum.topic">Forum</option>
            </select>
          </div>
          {!rows.total && (
            <p role="status">{pl ? 'Nie znaleziono treści.' : 'No matches.'}</p>
          )}
          {rows.edges.map((row) => (
            <label
              key={row.targetKey}
              style={{
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                padding: '16px 2px',
                borderBottom: '1px solid #94a3b866',
              }}
            >
              <input
                type="checkbox"
                checked={selected.includes(row.targetKey)}
                onChange={(event) =>
                  setSelected(
                    event.target.checked
                      ? [...selected, row.targetKey]
                      : selected.filter((id) => id !== row.targetKey),
                  )
                }
                style={{ width: 18, height: 18, accentColor: '#0f766e' }}
              />
              <span>
                <strong>{row.title}</strong>
                <br />
                <small>
                  {row.targetType} · {row.replies}{' '}
                  {pl ? 'odpowiedzi' : 'replies'}
                </small>
              </span>
            </label>
          ))}
        </div>
        <aside
          style={{
            background: '#0f766e0d',
            border: '1px solid #0f766e55',
            borderRadius: 16,
            padding: '16px 20px',
            alignSelf: 'start',
          }}
        >
          <h2 style={{ marginTop: 0, fontSize: 19 }}>
            {pl ? 'Podgląd artykułu' : 'Article preview'}
          </h2>
          <p>{pl ? 'Instalacja VitNode' : 'Installing VitNode'}</p>
          <hr style={{ border: 0, borderTop: '1px solid #0f766e44' }} />
          <p aria-live="polite">
            {pl ? 'Zobacz też' : 'Further reading'} ({linked.length})
          </p>
          {linked.map((row) => (
            <div key={row.targetKey} style={{ padding: '10px 0' }}>
              <small>{row.targetType}</small>
              <br />
              <strong>{row.title}</strong>
            </div>
          ))}
        </aside>
      </section>
    </main>
  )
}
