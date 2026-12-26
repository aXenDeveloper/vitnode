import React from "react";
import { createPortal } from "react-dom";

import type { AnalyticsReportViewProps, PrototypeSlots } from "../reports";

import { useAnalyticsReport } from "../report-context";
import { Focus } from "./focus";
import { Pulse } from "./pulse";
import { Rank } from "./rank";
import { Details, useMetrics } from "./report";
import "./picker.css";

const names = ["Base", "Pulse", "Rank", "Focus"];
const readVariant = () => {
  const index = Number(new URLSearchParams(location.search).get("v")) - 1;
  return names[index] ? index : 0;
};

const persist = (next: number) => {
  const url = new URL(location.href);
  url.searchParams.set("v", String(next + 1));
  window.history.replaceState(window.history.state, "", url);
};

const Picker = ({
  current,
  select,
  replay,
}: {
  current: number;
  select: (index: number) => void;
  replay: () => void;
}) => {
  const nav = React.useRef<HTMLElement>(null);
  React.useLayoutEffect(() => {
    const picker = nav.current;
    if (!picker) return;
    const move = () => {
      const active = picker.querySelector<HTMLElement>("[data-active]");
      const highlight = picker.querySelector<HTMLElement>(
        ".proto-picker-highlight",
      );
      if (!active || !highlight) return;
      highlight.style.width = `${active.offsetWidth}px`;
      highlight.style.transform = `translateX(${active.offsetLeft}px)`;
    };
    move();
    window.addEventListener("resize", move);
    return () => window.removeEventListener("resize", move);
  }, [current]);
  React.useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() =>
        nav.current?.setAttribute("data-ready", ""),
      );
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  React.useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey ||
        event.isComposing
      )
        return;
      if (
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable ||
          event.target.closest(
            "input,textarea,select,[role=dialog],[role=menu],[role=listbox],[role=application],[data-slot=chart]",
          ))
      )
        return;
      const { key } = event;
      if (key === "ArrowLeft")
        select((current + names.length - 1) % names.length);
      else if (key === "ArrowRight") select((current + 1) % names.length);
      else if (key.toLowerCase() === "r") replay();
      else if (names[Number(key) - 1]) select(Number(key) - 1);
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [current, select, replay]);
  return createPortal(
    <nav className="proto-picker" aria-label="Prototype variants" ref={nav}>
      <span className="proto-picker-highlight" aria-hidden="true" />
      {names.map((name, index) => (
        <button
          type="button"
          className="proto-picker-item"
          key={name}
          data-active={index === current ? "" : undefined}
          aria-current={index === current ? "true" : undefined}
          onClick={() => select(index)}
        >
          {name}
        </button>
      ))}
      <span className="proto-picker-divider" aria-hidden="true" />
      <button
        type="button"
        className="proto-picker-item proto-picker-replay"
        aria-label="Replay animation (R)"
        onClick={replay}
      >
        ↻
      </button>
    </nav>,
    document.body,
  );
};

type Props = AnalyticsReportViewProps & {
  slots: PrototypeSlots;
  children: React.ReactNode;
};

const Report = ({
  slots,
  variant,
  iteration,
  children,
  ...props
}: Props & { variant: number; iteration: number }) => {
  const metrics = useMetrics(props);
  const Layout = [Pulse, Rank, Focus][variant - 1];
  if (!Layout || !metrics.active) return <>{children}</>;
  return (
    <>
      <Layout
        replay={iteration > 0}
        {...metrics}
        active={metrics.active}
        {...props}
      />
      <Details {...props} slots={slots} />
    </>
  );
};

const Prototype = ({ children, ...props }: Props) => {
  const { data } = useAnalyticsReport();
  const [current, setCurrent] = React.useState(readVariant);
  const [iteration, setIteration] = React.useState(0);
  const replay = React.useCallback(() => setIteration(i => i + 1), []);
  const select = React.useCallback((next: number) => {
    setCurrent(next);
    setIteration(0);
    persist(next);
  }, []);
  React.useEffect(() => {
    const restore = () => setCurrent(readVariant());
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  React.useEffect(() => {
    if (current && readVariant() !== current) persist(current);
  }, [current, props.search]);
  return (
    <>
      <Report
        key={[data.report, current, iteration].join("-")}
        {...props}
        variant={current}
        iteration={iteration}
      >
        {children}
      </Report>
      <div aria-hidden className="h-14" />
      <Picker current={current} select={select} replay={replay} />
    </>
  );
};

export default Prototype;
