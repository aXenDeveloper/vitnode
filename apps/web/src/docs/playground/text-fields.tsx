import {
  type PlaygroundControl,
  type PlaygroundControlContext,
  PlaygroundText,
  type PlaygroundValues,
} from './shell'

/** Keys of `V` that hold a string, leaving out its index signature. */
type StringKey<V> = keyof {
  [
    K in keyof V as string extends K ? never : V[K] extends string ? K : never
  ]: V[K]
} &
  string

interface TextField<V> {
  key: StringKey<V>
  label: string
  placeholder?: string
}

/** One labelled text input per field, inside a custom playground control. */
export const PlaygroundTextFields = <V extends PlaygroundValues>({
  context: { id, set, values },
  fields,
}: {
  context: PlaygroundControlContext<V>
  fields: TextField<V>[]
}) => (
  <div className="flex flex-col gap-3">
    {fields.map((field, index) => {
      const inputId = index === 0 ? id : `${id}-${field.key}`
      return (
        <div className="flex flex-col gap-1.5" key={field.key}>
          <label className="text-muted-foreground text-xs" htmlFor={inputId}>
            {field.label}
          </label>
          <PlaygroundText
            id={inputId}
            onChange={(value) => set({ [field.key]: value } as Partial<V>)}
            placeholder={field.placeholder}
            value={String(values[field.key])}
          />
        </div>
      )
    })}
  </div>
)

/**
 * A custom control with one labelled text input per field, for a prop such as
 * `children` that stands for several texts (a title and a description).
 */
export const textFields = <V extends PlaygroundValues>(
  fields: TextField<V>[],
): PlaygroundControl<V> => ({
  kind: 'custom',
  render: (context) => (
    <PlaygroundTextFields context={context} fields={fields} />
  ),
})
