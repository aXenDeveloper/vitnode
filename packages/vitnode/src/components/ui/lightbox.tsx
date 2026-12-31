import { imageSrcSet } from "@vitnode/api/lib/shared/images";
import { cn } from "cn";
import React from "react";
import { flushSync } from "react-dom";
import { useTranslations } from "use-intl";

import type { LightboxDialog as LightboxDialogComponent } from "./lightbox/dialog";
import type { LightboxItem } from "./lightbox/types";

import { Img, type ImgProps } from "./img";
import { setLightboxThumbHidden } from "./lightbox/thumb";
import { LIGHTBOX_VIEW_TRANSITION_NAME } from "./lightbox/types";

export type { LightboxItem } from "./lightbox/types";

const MORPH_ATTRIBUTE = "data-lightbox-morph";
/** Read by `view-transitions.css`. */
const RADIUS_PROPERTY = "--vitnode-lightbox-radius";

// The viewer (Embla, Motion, the gestures) loads on first intent - hover,
// focus or touch on a picture - so pages with pictures do not pay for it.
let LoadedDialog: null | typeof LightboxDialogComponent = null;
let dialogLoading: null | Promise<void> = null;

const loadDialog = async (): Promise<void> => {
  dialogLoading ??= import("./lightbox/dialog").then(
    loaded => {
      LoadedDialog = loaded.LightboxDialog;
    },
    (error: unknown) => {
      // The next hover or click tries again.
      dialogLoading = null;
      throw error;
    },
  );

  await dialogLoading;
};

const canMorph = (): boolean =>
  "startViewTransition" in document &&
  !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const isOnScreen = (element: Element): boolean => {
  const rect = element.getBoundingClientRect();

  return (
    rect.width > 0 &&
    rect.bottom > 0 &&
    rect.right > 0 &&
    rect.top < window.innerHeight &&
    rect.left < window.innerWidth
  );
};

const byDocumentOrder = (a: LightboxItem, b: LightboxItem): number => {
  const first = a.thumb();
  const second = b.thumb();
  if (!first || !second) return 0;

  return first.compareDocumentPosition(second) &
    Node.DOCUMENT_POSITION_FOLLOWING
    ? -1
    : 1;
};

interface LightboxState {
  index: number;
  items: LightboxItem[];
  /** Opened through a view transition, so it closes through one too. */
  morph: boolean;
  open: boolean;
}

interface LightboxContextValue {
  open: (id: string) => void;
  preload: () => void;
  register: (item: LightboxItem) => () => void;
}

const LightboxContext = React.createContext<LightboxContextValue | null>(null);

export interface LightboxGroupProps {
  children: React.ReactNode;
  /** Shown under the picture in the viewer, e.g. a link to where it was posted. */
  footer?: (item: LightboxItem, index: number) => React.ReactNode;
  /** Names the viewer for assistive technology. Defaults to "Image viewer". */
  label?: string;
}

/**
 * One gallery: every {@link LightboxImage} inside opens the same full-screen
 * viewer, in page order, to swipe or arrow-key between. The picture grows
 * from its place on the page through a view transition (a fade without view
 * transitions or with reduced motion) and shrinks back to whichever picture
 * is showing when the viewer closes.
 *
 * In the viewer: swipe or arrow keys to move, pinch, double-tap, wheel or
 * `+`/`-` to zoom, drag to pan a zoomed picture, and tap, drag or flick an
 * unzoomed one away (or `Escape`, ×, a tap beside it) to close.
 *
 * @example
 * <LightboxGroup footer={() => <Link href={topicHref}>Open topic</Link>}>
 *   {photos.map(photo => (
 *     <LightboxImage key={photo.src} {...photo} sizes="50vw" />
 *   ))}
 * </LightboxGroup>
 */
export const LightboxGroup = ({
  children,
  footer,
  label,
}: LightboxGroupProps) => {
  const itemsRef = React.useRef(new Map<string, LightboxItem>());
  const transitionRef = React.useRef<null | ViewTransition>(null);
  const [state, setState] = React.useState<LightboxState | null>(null);

  const register = React.useCallback((item: LightboxItem) => {
    itemsRef.current.set(item.id, item);

    return () => {
      itemsRef.current.delete(item.id);
    };
  }, []);

  const preload = React.useCallback(() => {
    void loadDialog();
  }, []);

  // Grows (or shrinks) the picture between `thumb` on the page and the
  // viewer. Without a thumb on screen the page only cross-fades.
  const morph = React.useCallback(
    (
      direction: "close" | "open",
      thumb: HTMLImageElement | null,
      update: () => void,
    ) => {
      const root = document.documentElement;
      const named = thumb && isOnScreen(thumb) ? thumb : null;
      root.setAttribute(MORPH_ATTRIBUTE, direction);
      // The morphing picture keeps the thumbnail's corners at the page end.
      if (named) {
        root.style.setProperty(
          RADIUS_PROPERTY,
          getComputedStyle(named).borderRadius,
        );
      }
      if (direction === "open" && named) {
        named.style.viewTransitionName = LIGHTBOX_VIEW_TRANSITION_NAME;
      }

      const transition = document.startViewTransition(() => {
        if (named) {
          named.style.viewTransitionName =
            direction === "open" ? "" : LIGHTBOX_VIEW_TRANSITION_NAME;
        }
        // The page copy stays put behind the backdrop the whole way: hidden
        // only while the picture flies, it would blink back in at the end.
        // Closing lands on it, so one hidden by a drag away shows again.
        setLightboxThumbHidden(named, false);
        flushSync(update);
      });
      transitionRef.current = transition;

      void transition.finished.finally(() => {
        if (named) named.style.viewTransitionName = "";
        setLightboxThumbHidden(named, false);
        if (transitionRef.current !== transition) return;

        transitionRef.current = null;
        root.removeAttribute(MORPH_ATTRIBUTE);
        root.style.removeProperty(RADIUS_PROPERTY);
      });
    },
    [],
  );

  const open = React.useCallback(
    (id: string) => {
      if (transitionRef.current) return;
      const items = [...itemsRef.current.values()]
        .filter(item => item.thumb())
        .toSorted(byDocumentOrder);
      const index = items.findIndex(item => item.id === id);
      if (index < 0) return;

      void loadDialog().then(() => {
        if (!canMorph()) {
          setState({ index, items, morph: false, open: true });

          return;
        }

        morph("open", items[index].thumb(), () => {
          setState({ index, items, morph: true, open: true });
        });
      });
    },
    [morph],
  );

  const close = (index: number) => {
    if (!state || transitionRef.current) return;
    const thumb = state.items[index]?.thumb() ?? null;
    const button = thumb?.closest("button");
    // A drag away may have hidden one; none stays hidden after the viewer.
    for (const item of state.items) {
      if (item.thumb() !== thumb) setLightboxThumbHidden(item.thumb(), false);
    }

    if (state.morph && canMorph()) {
      morph("close", thumb, () => {
        setLightboxThumbHidden(thumb, false);
        setState(null);
        button?.focus({ preventScroll: true });
      });

      return;
    }

    // The dialog plays its own exit, then `onClosed` unmounts it.
    setLightboxThumbHidden(thumb, false);
    setState({ ...state, index, open: false });
  };

  const changeIndex = React.useCallback((index: number) => {
    setState(current =>
      current && current.index !== index ? { ...current, index } : current,
    );
  }, []);

  const context = React.useMemo(
    () => ({ open, preload, register }),
    [open, preload, register],
  );
  const Dialog = LoadedDialog;

  return (
    <LightboxContext value={context}>
      {children}
      {state && Dialog ? (
        <Dialog
          footer={footer}
          index={state.index}
          items={state.items}
          label={label}
          morph={state.morph}
          onClose={close}
          onClosed={() => {
            setState(null);
          }}
          onIndexChange={changeIndex}
          open={state.open}
        />
      ) : null}
    </LightboxContext>
  );
};

/**
 * Whether the component is rendered inside a {@link LightboxGroup}. Lets a
 * component that brings its own gallery (like `RichTextContent`) join the
 * surrounding one instead, so the page's pictures open as one gallery.
 */
export const useInLightboxGroup = (): boolean =>
  React.useContext(LightboxContext) !== null;

export interface LightboxImageProps extends ImgProps {
  /** Classes of the button around the picture: layout and visibility. */
  className?: string;
  /** Classes of the picture on the page. */
  imageClassName?: string;
  /**
   * A larger file for the viewer when the page shows a smaller one. Not
   * needed with `variants`: the viewer picks the right one from them.
   */
  zoomSrc?: string;
}

const numberOf = (value: number | string | undefined): null | number => {
  const parsed = typeof value === "string" ? Number(value) : value;

  return parsed !== undefined && Number.isFinite(parsed) && parsed > 0
    ? parsed
    : null;
};

const LightboxTrigger = ({
  className,
  context,
  imageClassName,
  zoomSrc,
  ...image
}: LightboxImageProps & { context: LightboxContextValue }) => {
  const t = useTranslations("core.global.lightbox");
  const id = React.useId();
  const imageRef = React.useRef<HTMLImageElement>(null);
  const { alt, height, placeholder, src, variants, width } = image;
  const { register } = context;

  React.useEffect(() => {
    const naturalWidth = numberOf(width);
    const naturalHeight = numberOf(height);
    const largest = zoomSrc ?? src;

    // The gallery collects its pictures on mount; the cleanup takes them out.
    // react-doctor-disable-next-line react-doctor/no-pass-data-to-parent
    return register({
      alt,
      aspectRatio:
        naturalWidth && naturalHeight ? naturalWidth / naturalHeight : null,
      id,
      // `width`/`height` describe `src`; a `zoomSrc` may be any size.
      natural:
        !zoomSrc && naturalWidth && naturalHeight
          ? { height: naturalHeight, width: naturalWidth }
          : null,
      placeholder: placeholder ?? null,
      src: largest,
      srcSet:
        !zoomSrc && variants && variants.length > 0
          ? imageSrcSet(variants, { src, width: naturalWidth })
          : null,
      thumb: () => imageRef.current,
    });
  }, [alt, height, id, placeholder, register, src, variants, width, zoomSrc]);

  return (
    <button
      aria-haspopup="dialog"
      aria-label={alt ? t("open", { alt }) : t("open_untitled")}
      className={cn(
        "focus-visible:outline-ring block cursor-zoom-in rounded-md focus-visible:outline-2 focus-visible:outline-offset-2",
        className,
      )}
      data-slot="lightbox-image"
      onClick={() => {
        context.open(id);
      }}
      onFocus={context.preload}
      onPointerEnter={context.preload}
      type="button"
    >
      <Img {...image} className={imageClassName} ref={imageRef} />
    </button>
  );
};

/**
 * A picture that opens in the full-screen viewer when clicked. Inside a
 * {@link LightboxGroup} it joins that gallery; on its own it is a gallery of
 * one. Takes every {@link Img} prop (`variants`, `placeholder`, `sizes`, …).
 */
export const LightboxImage = (props: LightboxImageProps) => {
  const context = React.useContext(LightboxContext);
  if (!context) {
    return (
      <LightboxGroup>
        <LightboxImage {...props} />
      </LightboxGroup>
    );
  }

  return <LightboxTrigger context={context} {...props} />;
};
