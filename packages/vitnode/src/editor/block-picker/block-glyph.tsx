import type { ReactElement } from "react";

import { ShapesIcon } from "@phosphor-icons/react/ssr";

import type { BlockIcon } from "../../blocks/types";

export const BlockGlyph = ({
  icon: Icon = ShapesIcon,
}: {
  icon: BlockIcon | undefined;
}): ReactElement => <Icon aria-hidden weight="duotone" />;
