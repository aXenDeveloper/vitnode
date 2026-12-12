import { Expand, X } from 'lucide-react'
import { useRef, useState } from 'react'

import { ScreenFrame, ScreenShot } from '@/site/marketing/screen-frame'
import { type ScreenKey, SCREENS } from '@/site/marketing/screens'

import type { Solution } from './data'

interface Slide {
  bullets?: string[]
  screen: ScreenKey
  text: string
  title: string
}

const slidesFor = (solution: Solution) => {
  const slides: Slide[] = []
  for (const section of solution.sections) {
    if (section.type === 'feature') slides.push(section)
    if (section.type === 'ladder')
      slides.push({
        title: section.eyebrow,
        text: section.description,
        screen: section.screen,
      })
    if (section.type === 'gallery')
      for (const { screen, caption } of section.screens)
        slides.push({ screen, text: caption, title: SCREENS[screen].title })
  }
  return slides
}

export const Tour = ({ solution }: { solution: Solution }) => {
  const slides = slidesFor(solution)
  const [selected, select] = useState(0)
  const dialog = useRef<HTMLDialogElement>(null)
  const active = SCREENS[slides[selected].screen]
  return (
    <section aria-labelledby="tour-title" className="vs-section" id="tour">
      <h2 id="tour-title">Inside VitNode.</h2>
      <div className="vs-tour">
        <div className="grid min-w-0 content-start gap-6">
          <div aria-label="App screenshots" className="vs-switch" role="group">
            {slides.map(({ screen }, index) => (
              <button
                aria-pressed={selected === index}
                key={screen}
                onClick={() => select(index)}
                type="button"
              >
                {SCREENS[screen].title}
              </button>
            ))}
          </div>
          <div aria-live="polite" className="grid min-w-0">
            {slides.map(({ title, text, bullets, screen }, index) => (
              <div
                aria-hidden={selected !== index}
                className="vs-caption"
                key={screen}
              >
                <h3>{title}</h3>
                <p>{text}</p>
                {bullets && (
                  <ul className="text-muted-foreground grid list-disc gap-2 pl-5 text-sm leading-relaxed">
                    {bullets.map((bullet) => (
                      <li key={bullet}>{bullet}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>
        <button
          aria-haspopup="dialog"
          aria-label={`Enlarge ${active.title}`}
          className="vs-preview"
          onClick={() => dialog.current?.showModal()}
          type="button"
        >
          <ScreenFrame className="rounded-xl" screen={active} />
          <span className="bg-card text-card-foreground absolute right-4 bottom-4 grid size-11 place-items-center rounded-full border shadow-sm">
            <Expand aria-hidden className="size-4" />
          </span>
        </button>
      </div>
      <dialog
        aria-label={active.title}
        className="bg-card text-card-foreground m-auto w-11/12 max-w-400 rounded-2xl border backdrop:bg-black/70"
        ref={dialog}
      >
        <div className="flex items-center justify-between border-b px-4">
          <strong>{active.title}</strong>
          <button
            aria-label="Close screenshot"
            className="grid size-11 cursor-pointer place-items-center"
            onClick={() => dialog.current?.close()}
            type="button"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>
        <ScreenShot screen={active} />
      </dialog>
    </section>
  )
}
