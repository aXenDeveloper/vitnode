import {
  CaretDownIcon,
  CaretLeftIcon,
  CaretRightIcon,
  CaretUpIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import useEmblaCarousel, {
  type UseEmblaCarouselType,
} from "embla-carousel-react";
import { useReducedMotion } from "motion/react";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";

import {
  carouselStepFromKey,
  isEditableTarget,
  isRtlElement,
} from "./carousel-utils";

/** The Embla carousel API, received through {@link Carousel}'s `setApi`. */
type CarouselApi = UseEmblaCarouselType[1];
type UseCarouselParameters = Parameters<typeof useEmblaCarousel>;
type CarouselOptions = UseCarouselParameters[0];
type CarouselPlugin = UseCarouselParameters[1];

/** Options of {@link Carousel}. */
interface CarouselProps {
  /** Embla options, e.g. `{ loop: true }`. */
  opts?: CarouselOptions;
  /** Scroll axis. Defaults to `"horizontal"`. */
  orientation?: "horizontal" | "vertical";
  /** Embla plugins, e.g. autoplay. */
  plugins?: CarouselPlugin;
  /**
   * Receives the Embla API once the carousel is ready, for driving it from
   * outside.
   */
  setApi?: (api: CarouselApi) => void;
}

type CarouselContextProps = CarouselProps & {
  api: ReturnType<typeof useEmblaCarousel>[1];
  canScrollNext: boolean;
  canScrollPrev: boolean;
  carouselRef: ReturnType<typeof useEmblaCarousel>[0];
  scrollNext: () => void;
  scrollPrev: () => void;
};

const CarouselContext = React.createContext<CarouselContextProps | null>(null);

function useCarousel() {
  const context = React.use(CarouselContext);

  if (!context) {
    throw new Error("useCarousel must be used within a <Carousel />");
  }

  return context;
}

/**
 * An Embla carousel region (`aria-roledescription="carousel"`). Arrow keys move
 * between slides, respecting right-to-left layouts, except while typing in a
 * field.
 */
function Carousel({
  orientation = "horizontal",
  opts,
  setApi,
  plugins,
  className,
  children,
  ...props
}: CarouselProps & React.ComponentProps<"div">) {
  const shouldReduceMotion = useReducedMotion();
  const [carouselRef, api] = useEmblaCarousel(
    {
      duration: 20,
      ...opts,
      ...(shouldReduceMotion && { duration: 0 }),
      axis: orientation === "horizontal" ? "x" : "y",
    },
    plugins,
  );
  const subscribe = React.useCallback(
    (onChange: () => void) => {
      if (!api) return () => undefined;
      api.on("reInit", onChange);
      api.on("select", onChange);

      return () => {
        api.off("reInit", onChange);
        api.off("select", onChange);
      };
    },
    [api],
  );
  const canScrollPrev = React.useSyncExternalStore(
    subscribe,
    () => api?.canScrollPrev() ?? false,
    () => false,
  );
  const canScrollNext = React.useSyncExternalStore(
    subscribe,
    () => api?.canScrollNext() ?? false,
    () => false,
  );

  const scrollPrev = React.useCallback(() => {
    api?.scrollPrev();
  }, [api]);

  const scrollNext = React.useCallback(() => {
    api?.scrollNext();
  }, [api]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || isEditableTarget(event.target)) return;

    const step = carouselStepFromKey({
      isRtl: opts?.direction
        ? opts.direction === "rtl"
        : isRtlElement(event.currentTarget),
      key: event.key,
      orientation,
    });
    if (step === null) return;

    event.preventDefault();
    if (step === 1) {
      scrollNext();
    } else {
      scrollPrev();
    }
  };

  React.useEffect(() => {
    if (!api || !setApi) return;
    // `setApi` is how a parent gets the Embla API, which only exists after mount.
    // react-doctor-disable-next-line react-doctor/no-pass-data-to-parent, react-doctor/no-pass-live-state-to-parent, react-doctor/no-prop-callback-in-effect
    setApi(api);
  }, [api, setApi]);

  const context = React.useMemo(
    () => ({
      carouselRef,
      api,
      opts,
      orientation,
      scrollPrev,
      scrollNext,
      canScrollPrev,
      canScrollNext,
    }),
    [
      carouselRef,
      api,
      opts,
      orientation,
      scrollPrev,
      scrollNext,
      canScrollPrev,
      canScrollNext,
    ],
  );

  return (
    <CarouselContext.Provider value={context}>
      <div
        aria-roledescription="carousel"
        className={cn("relative", className)}
        data-slot="carousel"
        onKeyDown={handleKeyDown}
        role="region"
        {...props}
      >
        {children}
      </div>
    </CarouselContext.Provider>
  );
}

/** The scrolling track that holds the slides. */
function CarouselContent({ className, ...props }: React.ComponentProps<"div">) {
  const { carouselRef, orientation } = useCarousel();

  return (
    <div
      className="overflow-hidden"
      data-slot="carousel-content"
      ref={carouselRef}
    >
      <div
        className={cn(
          "flex",
          orientation === "horizontal" ? "-ms-4" : "-mt-4 flex-col",
          className,
        )}
        {...props}
      />
    </div>
  );
}

/** One slide (`aria-roledescription="slide"`). */
function CarouselItem({ className, ...props }: React.ComponentProps<"div">) {
  const { orientation } = useCarousel();

  return (
    <div
      aria-roledescription="slide"
      className={cn(
        "min-w-0 shrink-0 grow-0 basis-full",
        orientation === "horizontal" ? "ps-4" : "pt-4",
        className,
      )}
      data-slot="carousel-item"
      role="group"
      {...props}
    />
  );
}

/**
 * Scrolls to the previous slide; disabled at the start. Labelled with the
 * translated "Previous".
 */
function CarouselPrevious({
  className,
  variant = "outline",
  size = "icon-sm",
  ...props
}: React.ComponentProps<typeof Button>) {
  const { orientation, scrollPrev, canScrollPrev } = useCarousel();
  const t = useTranslations("core.global");

  return (
    <Button
      aria-label={t("previous")}
      className={cn(
        "absolute touch-manipulation rounded-full",
        orientation === "horizontal"
          ? "inset-y-0 -inset-s-12 my-auto"
          : "inset-x-0 -top-12 mx-auto",
        className,
      )}
      data-slot="carousel-previous"
      disabled={!canScrollPrev}
      focusableWhenDisabled
      onClick={scrollPrev}
      size={size}
      variant={variant}
      {...props}
    >
      {orientation === "horizontal" ? (
        <CaretLeftIcon aria-hidden className="rtl:rotate-180" />
      ) : (
        <CaretUpIcon aria-hidden />
      )}
    </Button>
  );
}

/**
 * Scrolls to the next slide; disabled at the end. Labelled with the translated
 * "Next".
 */
function CarouselNext({
  className,
  variant = "outline",
  size = "icon-sm",
  ...props
}: React.ComponentProps<typeof Button>) {
  const { orientation, scrollNext, canScrollNext } = useCarousel();
  const t = useTranslations("core.global");

  return (
    <Button
      aria-label={t("next")}
      className={cn(
        "absolute touch-manipulation rounded-full",
        orientation === "horizontal"
          ? "inset-y-0 -inset-e-12 my-auto"
          : "inset-x-0 -bottom-12 mx-auto",
        className,
      )}
      data-slot="carousel-next"
      disabled={!canScrollNext}
      focusableWhenDisabled
      onClick={scrollNext}
      size={size}
      variant={variant}
      {...props}
    >
      {orientation === "horizontal" ? (
        <CaretRightIcon aria-hidden className="rtl:rotate-180" />
      ) : (
        <CaretDownIcon aria-hidden />
      )}
    </Button>
  );
}

export {
  Carousel,
  type CarouselApi,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  useCarousel,
};
