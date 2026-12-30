import {
  ArrowCounterClockwiseIcon,
  FileTextIcon,
  ImageIcon,
  UploadIcon,
  WarningIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
} from "@vitnode/core/components/ui/attachment";

import adminDashboardLight from "@/docs/assets/admin-dashboard-light-800.webp";

import type { JsxNode } from "../jsx-code";

import { iconWeight } from "../icon-weight";
import { definePlayground, PlaygroundText, unlessDefault } from "../shell";

type State = "done" | "error" | "idle" | "processing" | "uploading";

interface Values extends Record<string, unknown> {
  description: string;
  orientation: "horizontal" | "vertical";
  size: "default" | "sm" | "xs";
  state: State;
  title: string;
  variant: "icon" | "image";
}

const ICONS = {
  done: { icon: FileTextIcon, name: "FileTextIcon" },
  error: { icon: WarningIcon, name: "WarningIcon" },
  idle: { icon: UploadIcon, name: "UploadIcon" },
  processing: { icon: ImageIcon, name: "ImageIcon" },
  uploading: { icon: FileTextIcon, name: "FileTextIcon" },
} satisfies Record<State, unknown>;

// What a real upload row offers in each state.
const ACTIONS = {
  done: { icon: XIcon, iconName: "XIcon", verb: "Remove" },
  error: {
    icon: ArrowCounterClockwiseIcon,
    iconName: "ArrowCounterClockwiseIcon",
    verb: "Retry",
  },
  idle: null,
  processing: null,
  uploading: { icon: XIcon, iconName: "XIcon", verb: "Cancel" },
} satisfies Record<State, unknown>;

const preset = (
  state: State,
  title: string,
  description: string,
  variant: Values["variant"] = "icon",
) => ({ label: state, values: { description, state, title, variant } });

export default definePlayground<Values>({
  initial: {
    description: "48 KB",
    orientation: "horizontal",
    size: "default",
    state: "done",
    title: "dashboard-screenshot.webp",
    variant: "image",
  },
  presets: [
    preset("idle", "Drop a cover image", "PNG, JPG · up to 5 MB"),
    preset("uploading", "community-banner.webp", "64%", "image"),
    preset("processing", "event-photos.zip", "Making thumbnails"),
    preset("done", "forum-rules-2026.pdf", "1.2 MB"),
    preset("error", "meetup-recording.mov", "2 GB is over the 50 MB limit."),
  ],
  controls: {
    state: { kind: "select" },
    size: { kind: "select" },
    orientation: { kind: "select" },
    variant: { kind: "select" },
    children: {
      kind: "custom",
      render: ({ id, set, values }) => (
        <div className="flex flex-col gap-2">
          <PlaygroundText
            id={id}
            onChange={title => set({ title })}
            placeholder="forum-rules-2026.pdf"
            value={values.title}
          />
          <PlaygroundText
            id={`${id}-description`}
            onChange={description => set({ description })}
            placeholder="1.2 MB"
            value={values.description}
          />
        </div>
      ),
    },
  },
  render: values => {
    const Icon = ICONS[values.state].icon;
    const action = ACTIONS[values.state];
    const title = values.title || "file.pdf";

    return (
      <Attachment
        className={values.orientation === "vertical" ? "w-48" : undefined}
        orientation={values.orientation}
        size={values.size}
        state={values.state}
      >
        <AttachmentMedia variant={values.variant}>
          {values.variant === "image" ? (
            <img
              alt=""
              decoding="async"
              height={433}
              loading="lazy"
              src={adminDashboardLight}
              width={800}
            />
          ) : (
            <Icon aria-hidden {...iconWeight(ICONS[values.state].name)} />
          )}
        </AttachmentMedia>
        <AttachmentContent>
          <AttachmentTitle>{title}</AttachmentTitle>
          {values.description ? (
            <AttachmentDescription>{values.description}</AttachmentDescription>
          ) : null}
        </AttachmentContent>
        {action ? (
          <AttachmentActions>
            <AttachmentAction aria-label={`${action.verb} ${title}`}>
              <action.icon />
            </AttachmentAction>
          </AttachmentActions>
        ) : null}
      </Attachment>
    );
  },
  code: values => {
    const action = ACTIONS[values.state];
    const title = values.title || "file.pdf";
    const media: JsxNode =
      values.variant === "image"
        ? { name: "img", props: { alt: "", src: { expression: "file.url" } } }
        : {
            name: ICONS[values.state].name,
            props: {
              "aria-hidden": true,
              ...iconWeight(ICONS[values.state].name),
            },
          };

    return {
      name: "Attachment",
      props: {
        state: unlessDefault(values.state, "done"),
        size: unlessDefault(values.size, "default"),
        orientation: unlessDefault(values.orientation, "horizontal"),
      },
      children: [
        {
          name: "AttachmentMedia",
          props: { variant: unlessDefault(values.variant, "icon") },
          children: [media],
        },
        {
          name: "AttachmentContent",
          children: [
            { name: "AttachmentTitle", children: [title] },
            values.description
              ? {
                  name: "AttachmentDescription",
                  children: [values.description],
                }
              : null,
          ],
        },
        action
          ? {
              name: "AttachmentActions",
              children: [
                {
                  name: "AttachmentAction",
                  props: { "aria-label": `${action.verb} ${title}` },
                  children: [
                    {
                      name: action.iconName,
                      props: { "aria-hidden": true },
                    },
                  ],
                },
              ],
            }
          : null,
      ],
    };
  },
});
