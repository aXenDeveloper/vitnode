import React from 'react'

import {
  computed,
  createFieldPolicy,
} from '../../../../packages/api/src/content/field-policy'

const price = computed({
  dependsOn: ['amount', 'seats'],
  resolve: ({ amount, seats }) => Number(amount) * Number(seats),
})

/** Interactive fixture. A real application constructs the policy on the server. */
export default function FieldsExample({ pl = false }: { pl?: boolean } = {}) {
  const [amount, setAmount] = React.useState(4900)
  const [seats, setSeats] = React.useState(3)
  const [staff, setStaff] = React.useState(true)
  const [online, setOnline] = React.useState(true)
  const [url, setUrl] = React.useState('https://vitnode.com')
  const policy = createFieldPolicy(
    {
      amount: { read: true, write: staff },
      seats: { read: true, write: true },
      fee: { read: staff, write: false },
      online: { read: true, write: true },
      url: {
        read: true,
        write: true,
        requiredWhen: { field: 'online', equals: true },
      },
    },
    { total: price },
  )
  const values = { amount, seats, fee: 1000, online, url }
  const validation = policy.validate({ online, url }, values)
  const view = policy.project(values)
  const currency = new Intl.NumberFormat(pl ? 'pl-PL' : 'en-GB', {
    style: 'currency',
    currency: 'PLN',
  })
  const control = {
    fontSize: 16,
    boxSizing: 'border-box',
    width: '100%',
    padding: 12,
    marginTop: 6,
    color: 'inherit',
    border: '1px solid #94a3b8',
    borderRadius: 10,
  } as const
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
      <h1 style={{ fontSize: 28 }}>
        {pl ? 'Rezerwacja warsztatu' : 'Workshop booking'}
      </h1>
      <p>
        {pl
          ? 'Zmień liczbę miejsc lub przełącz widok, aby sprawdzić uprawnienia.'
          : 'Change the seat count or switch views to check field permissions.'}
      </p>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns:
            'repeat(auto-fit, minmax(min(300px, 100%), 1fr))',
          gap: 24,
        }}
      >
        <section style={{ display: 'grid', gap: 14 }}>
          <label>
            {pl ? 'Widok' : 'Preview as'}
            <select
              style={control}
              value={staff ? 'staff' : 'member'}
              onChange={(event) => setStaff(event.target.value === 'staff')}
            >
              <option value="staff">{pl ? 'Organizator' : 'Organizer'}</option>
              <option value="member">{pl ? 'Uczestnik' : 'Attendee'}</option>
            </select>
          </label>
          <label>
            {pl ? 'Cena za osobę (PLN)' : 'Price per seat (PLN)'}
            <input
              type="number"
              disabled={!staff}
              min={0}
              step={0.01}
              max={10000}
              style={control}
              value={amount / 100}
              onChange={(event) =>
                setAmount(
                  Math.max(
                    0,
                    Math.min(
                      1000000,
                      Math.round(Number(event.target.value) * 100),
                    ),
                  ),
                )
              }
            />
          </label>
          <label>
            {pl ? 'Liczba miejsc' : 'Seats'}
            <input
              type="number"
              min={1}
              max={100}
              style={control}
              value={seats}
              onChange={(event) =>
                setSeats(
                  Math.max(
                    1,
                    Math.min(100, Math.trunc(Number(event.target.value))),
                  ),
                )
              }
            />
          </label>
          <label
            style={{
              minHeight: 44,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <input
              type="checkbox"
              checked={online}
              style={{ accentColor: '#0f766e', width: 18, height: 18 }}
              onChange={(event) => setOnline(event.target.checked)}
            />
            {pl ? 'Warsztat online' : 'Online workshop'}
          </label>
          {online && (
            <label>
              {pl ? 'Adres spotkania (wymagany)' : 'Meeting URL (required)'}
              <input
                type="url"
                required
                style={control}
                aria-invalid={!validation.ok}
                value={url}
                onChange={(event) => setUrl(event.target.value)}
              />
              {!validation.ok && (
                <span role="alert">
                  {pl ? 'Podaj adres spotkania.' : 'Enter a meeting URL.'}
                </span>
              )}
            </label>
          )}
        </section>
        <aside
          style={{
            background: '#0f766e0d',
            border: '1px solid #0f766e55',
            borderRadius: 16,
            padding: '16px 22px',
            alignSelf: 'start',
          }}
        >
          <h2 style={{ marginTop: 0, fontSize: 19 }}>
            {pl ? 'Podsumowanie' : 'Booking summary'}
          </h2>
          <p>VitNode · Content Engine</p>
          <p>
            {seats} × {currency.format(amount / 100)}
          </p>
          <hr style={{ border: 0, borderTop: '1px solid #0f766e44' }} />
          <p style={{ marginBottom: 0 }}>{pl ? 'Łącznie' : 'Total'}</p>
          <output style={{ fontSize: 30, fontWeight: 700 }}>
            {currency.format(Number(view.total) / 100)}
          </output>
          {Object.hasOwn(view, 'fee') && (
            <p>
              {pl ? 'Koszt wewnętrzny' : 'Internal cost'} ·{' '}
              {currency.format(Number(view.fee) / 100)}
            </p>
          )}
        </aside>
      </div>
    </main>
  )
}
