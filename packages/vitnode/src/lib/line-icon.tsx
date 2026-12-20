import type { IconProps, Icon as PhosphorIcon } from "@phosphor-icons/react";

import { forwardRef } from "react";

/**
 * Pins a line-only Phosphor icon to the regular weight.
 *
 * Line-only icons are drawn from open strokes with no closed shape (for
 * example `FunnelSimple`, `List`, `Plus`, `X`, carets and arrows). Their
 * duotone weight paints a filled box or circle behind the lines, so they are
 * rendered without `weight="duotone"`. Wrap one with this when you hand it to
 * a component that renders every icon it receives as duotone (an icon map, an
 * `icon` prop). The wrapper's weight wins over the one the component passes.
 *
 * Call it once at module scope, not during render.
 *
 * @example
 * const FILTER_ICONS = {
 *   all: lineIcon(FunnelSimpleIcon),
 *   solved: CheckCircleIcon,
 * };
 */
export const lineIcon = (Icon: PhosphorIcon): PhosphorIcon => {
  const LineIcon = forwardRef<SVGSVGElement, IconProps>((props, ref) => (
    <Icon {...props} ref={ref} weight="regular" />
  ));
  LineIcon.displayName = Icon.displayName;

  return LineIcon;
};
