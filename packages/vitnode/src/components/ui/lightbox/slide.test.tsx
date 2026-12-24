import { fireEvent, render } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { LightboxSlide } from "./slide";

it("brings the backdrop back when a drag away turns into a pinch", () => {
  const onDragProgress = vi.fn();
  const { container } = render(
    <LightboxSlide
      active
      item={{
        alt: "Harbour",
        aspectRatio: 1,
        id: "1",
        natural: { height: 400, width: 400 },
        placeholder: null,
        src: "/harbour.jpg",
        srcSet: null,
        thumb: () => null,
      }}
      near
      onClose={vi.fn()}
      onDragProgress={onDragProgress}
      onZoomChange={vi.fn()}
    />,
  );
  const surface = container.firstElementChild;
  if (!surface) throw new Error("no slide");
  Object.assign(surface, { setPointerCapture: vi.fn() });

  const first = { clientX: 100, pointerId: 1, pointerType: "touch" };
  fireEvent.pointerDown(surface, { ...first, clientY: 100 });
  fireEvent.pointerMove(surface, { ...first, clientY: 250 });
  expect(onDragProgress.mock.lastCall?.[0]).toBeLessThan(1);

  fireEvent.pointerDown(surface, {
    clientX: 200,
    clientY: 250,
    pointerId: 2,
    pointerType: "touch",
  });
  expect(onDragProgress).toHaveBeenLastCalledWith(1);
});
