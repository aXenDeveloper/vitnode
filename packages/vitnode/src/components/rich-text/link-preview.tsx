import { useState } from "react";
import { useLocale } from "use-intl";

import { useEditorConfig } from "@/components/editor-provider";
import { resolveEditorPreview } from "@/lib/editor-previews";
import { getVitNodeConfig } from "@/vitnode.config";

const pluginResolvers = () => {
  try {
    return getVitNodeConfig().plugins.flatMap(
      plugin => plugin.linkProviders ?? [],
    );
  } catch {
    return [];
  }
};

export const LinkPreview = ({
  href,
  embed,
  children,
}: {
  href: string;
  embed: boolean;
  children: React.ReactNode;
}) => {
  const { linkProviders, allowFrame } = useEditorConfig();
  const [accepted, accept] = useState("");
  const pl = useLocale().startsWith("pl");
  const result = resolveEditorPreview(href, [
    ...(linkProviders ?? []),
    ...pluginResolvers(),
  ]);
  if (!result) return <p>{children}</p>;
  const frame = result.frame;
  const permitted = embed && frame && (allowFrame?.(new URL(frame)) ?? true);

  return (
    <figure className="my-3 grid min-w-0 gap-2 rounded-lg p-4 shadow-sm ring-1 ring-current/15">
      <figcaption className="grid gap-1">
        <span className="text-muted-foreground text-xs">{result.title}</span>
        <span className="font-medium wrap-anywhere">{children}</span>
        <span className="text-muted-foreground truncate text-sm">
          {result.description}
        </span>
      </figcaption>
      {permitted &&
        frame &&
        (accepted === frame ? (
          <iframe
            className="aspect-video w-full"
            loading="lazy"
            referrerPolicy="no-referrer"
            sandbox="allow-scripts allow-presentation"
            src={frame}
            title={result.title}
          />
        ) : (
          <button
            className="text-primary justify-self-start text-sm underline"
            onClick={() => accept(frame)}
            type="button"
          >
            {pl ? "Wczytaj z " : "Load from "}
            {new URL(frame).hostname}
          </button>
        ))}
    </figure>
  );
};
