import { Skeleton } from "@vitnode/core/components/ui/skeleton";

import { definePlayground } from "../shell";

const SHAPES = {
  avatar: "size-12 rounded-full",
  line: "h-4 w-48",
  button: "h-8 w-24",
  image: "aspect-video w-48 rounded-xl",
} as const;

type Shape = (typeof SHAPES)[keyof typeof SHAPES];

interface Values extends Record<string, unknown> {
  className: Shape;
}

export default definePlayground<Values>({
  initial: { className: SHAPES.avatar },
  presets: Object.entries(SHAPES).map(([label, className]) => ({
    label,
    values: { className },
  })),
  controls: {
    className: { kind: "select", options: Object.values(SHAPES) },
  },
  render: values => <Skeleton className={values.className} />,
  code: values => ({
    name: "Skeleton",
    props: { className: values.className },
  }),
});
