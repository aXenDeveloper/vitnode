import { SpeakerHighIcon, SpeakerLowIcon } from "@phosphor-icons/react/ssr";
import { Slider } from "@vitnode/core/components/ui/slider";

export default function SliderExample() {
  return (
    <div className="not-prose flex w-full max-w-sm items-center gap-3">
      <SpeakerLowIcon
        aria-hidden="true"
        className="text-muted-foreground size-4 shrink-0"
        weight="duotone"
      />
      <Slider aria-label="Volume" defaultValue={40} showValue />
      <SpeakerHighIcon
        aria-hidden="true"
        className="text-muted-foreground size-4 shrink-0"
        weight="duotone"
      />
    </div>
  );
}
