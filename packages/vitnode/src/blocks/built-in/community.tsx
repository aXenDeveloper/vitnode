import {
  UsersIcon,
  ClockIcon,
  ShieldCheckIcon,
  ListIcon,
  ChartBarIcon,
  PulseIcon,
  EyeIcon,
} from "@phosphor-icons/react/ssr";
import {
  onlineSchema,
  recentMembersSchema,
  staffOnlineSchema,
  legendSchema,
  statsSchema,
  recentActivitySchema,
  recentlyViewedSchema,
} from "@vitnode/api/blocks/built-in";
import React from "react";

import { defineBlock } from "../define";

const LiveWidget = React.lazy(async () => await import("./community-view"));

export const communityBlocks = [
  defineBlock({
    ...onlineSchema,
    icon: UsersIcon,
    component: ({ data }) => (
      <React.Suspense fallback={null}>
        <LiveWidget kind="online" data={data} />
      </React.Suspense>
    ),
  }),
  defineBlock({
    ...recentMembersSchema,
    icon: ClockIcon,
    component: ({ data }) => (
      <React.Suspense fallback={null}>
        <LiveWidget kind="recent-members" data={data} />
      </React.Suspense>
    ),
  }),
  defineBlock({
    ...staffOnlineSchema,
    icon: ShieldCheckIcon,
    component: ({ data }) => (
      <React.Suspense fallback={null}>
        <LiveWidget kind="staff-online" data={data} />
      </React.Suspense>
    ),
  }),
  defineBlock({
    ...legendSchema,
    icon: ListIcon,
    component: ({ data }) => (
      <React.Suspense fallback={null}>
        <LiveWidget kind="role-legend" data={data} />
      </React.Suspense>
    ),
  }),
  defineBlock({
    ...statsSchema,
    icon: ChartBarIcon,
    component: ({ data }) => (
      <React.Suspense fallback={null}>
        <LiveWidget kind="community-stats" data={data} />
      </React.Suspense>
    ),
  }),
  defineBlock({
    ...recentActivitySchema,
    icon: PulseIcon,
    component: ({ data }) => (
      <React.Suspense fallback={null}>
        <LiveWidget kind="recent-activity" data={data} />
      </React.Suspense>
    ),
  }),
  defineBlock({
    ...recentlyViewedSchema,
    icon: EyeIcon,
    component: ({ data }) => (
      <React.Suspense fallback={null}>
        <LiveWidget kind="recently-viewed" data={data} />
      </React.Suspense>
    ),
  }),
];
