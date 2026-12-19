import { ConfettiIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@vitnode/core/components/ui/button'
import { confetti } from '@vitnode/core/components/ui/confetti'

import { definePlayground, PlaygroundSelect } from '../shell'

const PALETTES = {
  theme: undefined,
  brand: ['var(--primary)', 'var(--chart-2)'],
  gold: ['#f5c542', '#e8a317', '#fde68a'],
}

type Palette = keyof typeof PALETTES

interface Values extends Record<string, unknown> {
  angle: number
  colors: Palette
  count: number
  power: number
  spread: number
}

const DEFAULTS = { angle: 90, count: 80, power: 1, spread: 70 }

/** The `confetti()` call for the current values, laid out as a multi-line handler. */
const callExpression = (values: Values) => {
  const palette = PALETTES[values.colors]
  const options = [
    values.angle !== DEFAULTS.angle && `angle: ${values.angle}`,
    palette && `colors: [${palette.map((color) => `'${color}'`).join(', ')}]`,
    values.count !== DEFAULTS.count && `count: ${values.count}`,
    'origin: event.currentTarget',
    values.power !== DEFAULTS.power && `power: ${values.power}`,
    values.spread !== DEFAULTS.spread && `spread: ${values.spread}`,
  ].filter(Boolean)

  const inline = `(event) => void confetti({ ${options.join(', ')} })`
  if (options.length === 1) return inline

  // The code block indents only the first line of a prop, so the handler
  // carries its own indentation for the lines after it.
  return [
    '(event) =>',
    '    void confetti({',
    ...options.map((option) => `      ${option},`),
    '    })',
    '  ',
  ].join('\n')
}

export default definePlayground<Values>({
  initial: { ...DEFAULTS, colors: 'theme' },
  controls: {
    count: { kind: 'number', min: 10, max: 300, step: 10 },
    angle: { kind: 'number', min: 0, max: 180, step: 15 },
    spread: { kind: 'number', min: 10, max: 180, step: 10 },
    power: { kind: 'number', min: 0.5, max: 2, step: 0.25 },
    colors: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={(colors) => set({ colors: colors as Palette })}
          options={Object.keys(PALETTES)}
          value={values.colors}
        />
      ),
    },
  },
  render: (values) => (
    <Button
      onClick={(event) =>
        void confetti({
          angle: values.angle,
          colors: PALETTES[values.colors],
          count: values.count,
          origin: event.currentTarget,
          power: values.power,
          spread: values.spread,
        })
      }
    >
      <ConfettiIcon aria-hidden weight="duotone" />
      Celebrate
    </Button>
  ),
  code: (values) => ({
    name: 'Button',
    props: { onClick: { expression: callExpression(values) } },
    children: [
      {
        name: 'ConfettiIcon',
        props: { 'aria-hidden': true, weight: 'duotone' },
      },
      'Celebrate',
    ],
  }),
})
