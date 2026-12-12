import { ActionSwapButton } from '@vitnode/core/components/ui/action-swap'
import {
  ArrowUpRight,
  BadgeCheck,
  FilePenLine,
  Languages,
  LockKeyhole,
  RotateCcw,
} from 'lucide-react'
import { useState } from 'react'

import { HomePet } from '@/site/home/home-pet'

/** "More in common": three small working demos of what every plugin gets from core. */
export const HubBenefits = () => {
  const [locked, lock] = useState(true)
  const [translated, translate] = useState(false)
  return (
    <section
      aria-label="Plugin benefits"
      className="ps-benefit-stage"
      id="benefits"
    >
      <div className="ps-wrap ps-block">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="ps-copy">
            <h2>
              More in common. <span>Less to build.</span>
            </h2>
          </div>
          <a className="ps-link" href="/docs/dev/plugins/create">
            Explore the plugin guide <ArrowUpRight aria-hidden />
          </a>
        </div>
        <div className="ps-benefits">
          <article className="ps-azure">
            <h3>One profile.</h3>
            <p>Members keep their name, photo and roles across plugins.</p>
            <div className="ps-display">
              <div className="ps-slip ps-profile">
                <HomePet className="h-20 w-18" state="coffee" />
                <div>
                  <strong className="inline-flex items-center gap-1">
                    Tabby{' '}
                    <BadgeCheck aria-hidden className="text-primary size-4" />
                  </strong>
                  <p>Editor</p>
                </div>
              </div>
            </div>
          </article>
          <article className="ps-jade">
            <h3>Familiar permissions.</h3>
            <p>Choose who can read a new guide. Try changing access.</p>
            <div className="ps-display">
              <div className="ps-slip grid w-full max-w-72 gap-4">
                <strong className="flex items-center gap-2">
                  <FilePenLine aria-hidden className="size-5" />
                  Team handbook
                </strong>
                <button
                  aria-checked={locked}
                  className="ps-toggle"
                  onClick={() => lock(!locked)}
                  role="switch"
                  type="button"
                >
                  <LockKeyhole aria-hidden className="size-4" />
                  Members only
                  <span aria-hidden />
                </button>
                <p aria-live="polite">
                  {locked ? 'Sign in to read.' : 'Anyone can read.'}
                </p>
              </div>
            </div>
          </article>
          <article className="ps-amber">
            <h3>Translation on demand.</h3>
            <p>Let readers translate an update without leaving your app.</p>
            <div className="ps-display">
              <div className="ps-slip grid gap-3">
                <strong
                  aria-live="polite"
                  className="ps-arrive"
                  key={String(translated)}
                  lang={translated ? 'en' : 'pl'}
                >
                  {translated ? 'The cat is in charge.' : 'Kot tu rządzi.'}
                </strong>
                <ActionSwapButton
                  className="ps-link cursor-pointer"
                  items={[
                    {
                      id: 'pl',
                      icon: <Languages aria-hidden />,
                      label: 'Translate',
                    },
                    {
                      id: 'en',
                      icon: <RotateCcw aria-hidden />,
                      label: 'Show original',
                    },
                  ]}
                  onValueChange={(value) => translate(value === 'en')}
                  variant="ghost"
                />
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>
  )
}
