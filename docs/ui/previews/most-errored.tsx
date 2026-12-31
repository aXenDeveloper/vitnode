import {
  MostErrored,
  type MostErroredSource,
} from "@vitnode/core/components/ui/most-errored";
import { useEffect, useState } from "react";

const at = (time: string) => new Date(`2026-03-14T${time}:00`);

const SOURCES: MostErroredSource[] = [
  {
    error: "Mail server didn’t answer",
    failed: 12,
    failures: [
      {
        at: at("16:42"),
        id: 1,
        message: "Connection to 192.0.2.24 timed out after 10 seconds",
      },
      {
        at: at("16:12"),
        id: 2,
        message: "Connection to 192.0.2.24 timed out after 10 seconds",
      },
      { at: at("15:58"), id: 3, message: "The server closed the connection" },
    ],
    id: "newsletter",
    name: "Send newsletter",
    total: 180,
  },
  {
    error: "Image is too large",
    failed: 7,
    failures: [
      { at: at("14:20"), id: 4, message: "harbour.png is 64 MB, over 50 MB" },
      { at: at("11:05"), id: 5, message: "skyline.tiff is 81 MB, over 50 MB" },
    ],
    id: "covers",
    name: "Resize covers",
    total: 28,
  },
  {
    error: "Address not found",
    failed: 4,
    failures: [
      { at: at("13:31"), id: 6, message: "hooks.example.com has no address" },
    ],
    id: "webhooks",
    name: "Deliver webhooks",
    total: 96,
  },
  {
    error: "Disk is full",
    failed: 1,
    failures: [
      { at: at("03:00"), id: 7, message: "Needed 4.1 GB, 3.8 GB was free" },
    ],
    id: "backup",
    name: "Nightly backup",
    total: 6,
  },
];

const MostErroredPreview = () => {
  const [sources, setSources] = useState(SOURCES);
  const isRetrying = sources.some(({ state }) => state === "retrying");

  useEffect(() => {
    if (!isRetrying) return;
    const timer = setTimeout(() => {
      setSources(current =>
        current.map(source =>
          source.state === "retrying"
            ? { ...source, failed: 0, state: "cleared" }
            : source,
        ),
      );
    }, 1400);

    return () => clearTimeout(timer);
  }, [isRetrying]);

  return (
    <MostErrored
      className="not-prose w-full max-w-xl"
      labels={{
        cleared: "Passed on retry",
        failed: "failed",
        note: (name, every) => `${name} fails most often, 1 run in ${every}.`,
        of: total => `of ${total}`,
        passed: "All passed",
        retry: failed => `Retry ${failed} failed`,
        retrying: "Retrying…",
        total: total => `of ${total} runs`,
      }}
      onRetry={id =>
        setSources(current =>
          current.map(source =>
            source.id === id ? { ...source, state: "retrying" } : source,
          ),
        )
      }
      period="Last 24 hours"
      sources={sources}
      title="Most errored"
    />
  );
};

export default MostErroredPreview;
