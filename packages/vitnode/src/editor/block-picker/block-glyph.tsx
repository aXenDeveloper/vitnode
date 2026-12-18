import type { ReactElement } from "react";

import { ShapesIcon } from "@/icons/shapes";

import type { BlockIcon } from "../../blocks/types";

export const BlockGlyph = ({
  icon: Icon = ShapesIcon,
}: {
  icon: BlockIcon | undefined;
}): ReactElement => <Icon />;
