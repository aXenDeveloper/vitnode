import {
  ToggleGroup,
  ToggleGroupItem,
} from "@vitnode/core/components/ui/toggle-group";

import {
  type PlaygroundControl,
  PlaygroundSelect,
  PlaygroundText,
  type PlaygroundValues,
} from "./shell";

interface IconTextValues extends PlaygroundValues {
  children: string;
  icon: string;
  /** Which side the icon is on; components with a fixed side leave it out. */
  iconPosition?: "end" | "start";
}

/** A custom control for `children` that hold a text and an optional icon. */
export const iconText = <V extends IconTextValues>({
  icons,
  isPositionFixed,
  label,
  placeholder,
}: {
  icons: Record<string, unknown>;
  /** Disables the side toggle while the icon stands alone. */
  isPositionFixed?: (values: V) => boolean;
  label: string;
  placeholder?: string;
}): PlaygroundControl<V> => ({
  kind: "custom",
  render: ({ id, set, values }) => {
    const update = (patch: Partial<IconTextValues>) => set(patch as Partial<V>);

    return (
      <div className="flex flex-col gap-2">
        <PlaygroundText
          id={id}
          onChange={children => update({ children })}
          placeholder={placeholder}
          value={values.children}
        />
        <div className="flex flex-wrap gap-2">
          <div className="w-48">
            <PlaygroundSelect
              aria-label={label}
              id={`${id}-icon`}
              onChange={icon => update({ icon })}
              options={["none", ...Object.keys(icons)]}
              value={values.icon}
            />
          </div>
          {values.iconPosition ? (
            <ToggleGroup
              aria-label="Icon position"
              disabled={values.icon === "none" || isPositionFixed?.(values)}
              onValueChange={(value: string[]) => {
                const [next] = value;
                if (next === "start" || next === "end")
                  update({ iconPosition: next });
              }}
              value={[values.iconPosition]}
            >
              <ToggleGroupItem value="start">Start</ToggleGroupItem>
              <ToggleGroupItem value="end">End</ToggleGroupItem>
            </ToggleGroup>
          ) : null}
        </div>
      </div>
    );
  },
});
