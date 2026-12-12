import { Link } from '@tanstack/react-router'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@vitnode/core/components/ui/accordion'
import {
  ArrowDown,
  ArrowLeft,
  ArrowUpRight,
  Check,
  Clock,
  Plug,
  Rocket,
} from 'lucide-react'

import { MarketingPage } from '@/site/marketing/marketing-page'
import { ActionLink, TextLink } from '@/site/marketing/shared'

import {
  type Solution,
  SOLUTION_ICONS,
  SOLUTIONS,
  type SolutionSection,
} from './data'
import { Scene } from './scenes'
import { Tour } from './tour'

const statusInfo = {
  available: { Icon: Check, label: 'Available', tone: 'text-success' },
  plugin: { Icon: Plug, label: 'Build a plugin', tone: 'text-primary' },
  roadmap: {
    Icon: Clock,
    label: 'On the roadmap',
    tone: 'text-muted-foreground',
  },
}

const Details = ({ section }: { section: SolutionSection }) => {
  switch (section.type) {
    case 'before-after':
      return (
        <div className="grid gap-5 md:grid-cols-2">
          {(['before', 'after'] as const).map((stage) => (
            <div className="vs-compare" data-stage={stage} key={stage}>
              <h3>{stage === 'before' ? 'Before' : 'With VitNode'}</h3>
              <ul className="grid gap-4">
                {section[stage].map((entry) => (
                  <li
                    className="flex gap-3 text-pretty leading-relaxed"
                    key={entry}
                  >
                    {stage === 'before' ? (
                      <span aria-hidden>–</span>
                    ) : (
                      <Check
                        aria-hidden
                        className="text-success mt-1 size-5 shrink-0"
                      />
                    )}
                    {entry}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )
    case 'checklist':
      return (
        <ul className="vs-checklist">
          {section.items.map(({ status, label }) => {
            const info = statusInfo[status]
            return (
              <li key={label}>
                <span>{label}</span>
                <span className={info.tone}>
                  <info.Icon aria-hidden className="size-4" />
                  {info.label}
                </span>
              </li>
            )
          })}
        </ul>
      )
    case 'faq':
      return (
        <Accordion className="w-full border-t">
          {section.items.map(({ question, answer }) => (
            <AccordionItem key={question} value={question}>
              <AccordionTrigger className="py-5 text-base font-medium text-pretty sm:text-lg">
                {question}
              </AccordionTrigger>
              <AccordionContent className="text-muted-foreground text-base leading-relaxed text-pretty">
                {answer}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      )
    case 'feature':
    case 'gallery':
      return null
    case 'flow':
      return (
        <ol className="vs-steps">
          {section.steps.map(({ Icon, title, text }, index) => (
            <li key={title}>
              <span className="vs-step-icon">
                <Icon aria-hidden className="size-5" />
              </span>
              <h3>
                {index + 1}. {title}
              </h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
      )
    case 'ladder':
      return (
        <ol className="vs-steps">
          {section.tiers.map(({ name, perks }) => (
            <li className="vs-role" key={name}>
              <h3>{name}</h3>
              <ul className="grid gap-2">
                {perks.map((perk) => (
                  <li
                    className="flex items-start gap-2 text-sm leading-relaxed"
                    key={perk}
                  >
                    <Check aria-hidden className="mt-1 size-4 shrink-0" />
                    {perk}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )
    case 'model':
      return (
        <ul className="vs-steps">
          {section.types.map(({ name, fields }) => (
            <li
              className="bg-card text-card-foreground rounded-2xl border p-5"
              key={name}
            >
              <h3>{name}</h3>
              <ul className="text-muted-foreground grid gap-2 text-sm leading-relaxed">
                {fields.map((field) => (
                  <li className="border-t pt-2" key={field}>
                    {field}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )
  }
}

const Start = () => (
  <ActionLink
    className="rounded-full"
    params={{ _splat: 'dev/setup' }}
    to="/docs/$"
  >
    <Rocket aria-hidden className="size-4" />
    Start building
  </ActionLink>
)

const Next = () => (
  <section aria-labelledby="start-heading" className="vs-start">
    <h2 id="start-heading">Have something else in mind?</h2>
    <p>Start with VitNode. Add a plugin for the part that makes it yours.</p>
    <div className="flex flex-wrap items-center justify-center gap-6">
      <Start />
      <TextLink to="/plugins">Browse plugins</TextLink>
    </div>
  </section>
)

const Cards = ({ except }: { except: Solution['slug'] }) => (
  <ul className="vs-related">
    {SOLUTIONS.filter((item) => item.slug !== except).map(
      ({ name, tagline, slug }) => {
        const Icon = SOLUTION_ICONS[slug]
        return (
          <li key={slug}>
            <Link className="vs-card" params={{ slug }} to="/solutions/$slug">
              <span className="vs-step-icon">
                <Icon aria-hidden className="size-5" />
              </span>
              <div className="grid gap-2">
                <h3>
                  {name}
                  <ArrowUpRight aria-hidden className="size-5 shrink-0" />
                </h3>
                <p>{tagline}</p>
              </div>
            </Link>
          </li>
        )
      },
    )}
  </ul>
)

export const SolutionPage = ({ solution }: { solution: Solution }) => {
  const sections = solution.sections.filter(
    (section) => section.type !== 'feature' && section.type !== 'gallery',
  )
  return (
    <MarketingPage className="vs-page">
      <div className="vs-wrap">
        <header className="vs-hero">
          <div className="grid content-center gap-6">
            <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
              <Link
                className="text-muted-foreground inline-flex min-h-11 items-center gap-2 underline-offset-4 hover:underline"
                to="/solutions"
              >
                <ArrowLeft aria-hidden className="size-4" />
                Solutions
              </Link>
              <span aria-hidden className="text-muted-foreground">
                /
              </span>
              {solution.name}
            </div>
            <h1>{solution.title}</h1>
            <p>{solution.description}</p>
            <div className="flex flex-wrap items-center gap-5">
              <Start />
              <a
                className="inline-flex min-h-11 items-center gap-2 font-medium underline-offset-4 hover:underline"
                href="#tour"
              >
                <ArrowDown aria-hidden className="size-4" />
                See the app
              </a>
            </div>
          </div>
          <Scene slug={solution.slug} />
        </header>
        <Tour solution={solution} />
        {sections.map((section) => (
          <section
            aria-labelledby={`${section.type}-title`}
            className="vs-section"
            data-kind={section.type}
            key={section.type}
          >
            <div className="grid content-start gap-4">
              <h2 id={`${section.type}-title`}>{section.title}</h2>
              {'description' in section && <p>{section.description}</p>}
            </div>
            <Details section={section} />
          </section>
        ))}
        <section aria-labelledby="other-title" className="vs-section">
          <h2 id="other-title">Other solutions.</h2>
          <Cards except={solution.slug} />
        </section>
        <Next />
      </div>
    </MarketingPage>
  )
}
