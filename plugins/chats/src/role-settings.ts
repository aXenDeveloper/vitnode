import { defineRoleSettings } from "@vitnode/api/lib/role-settings";

import { manifest } from "@/manifest.gen";

/**
 * AdminCP → Users → Roles → edit role → Chats. A member gets the most
 * permissive value of their roles; their own privacy settings, blocks and
 * account restrictions still win over every grant. Guests get nothing.
 */
export const roleSettings = defineRoleSettings(manifest, {
  access: {
    /** Open the inbox and take part in conversations. */
    use: { type: "boolean", default: true, guests: false },
  },
  conversations: {
    start: { type: "boolean", default: true, guests: false },
    /** Direct conversations and groups started in any 24 hours, requests included. */
    new_per_day: {
      type: "number",
      default: 10,
      max: 1000,
      unlimited: true,
      guests: false,
    },
    /** Open direct conversations the member started, plus groups they own. */
    max_active: {
      type: "number",
      default: 50,
      max: 10_000,
      unlimited: true,
      guests: false,
    },
  },
  groups: {
    create: { type: "boolean", default: true, guests: false },
    max_owned: {
      type: "number",
      default: 5,
      max: 1000,
      unlimited: true,
      guests: false,
    },
    /** Accepted participants, the owner included. Decided by the owner's roles. */
    max_members: {
      type: "number",
      default: 10,
      min: 2,
      max: 250,
      guests: false,
    },
  },
  messages: {
    per_minute: {
      type: "number",
      default: 30,
      min: 1,
      max: 600,
      unlimited: true,
      guests: false,
    },
    max_length: {
      type: "number",
      default: 2000,
      min: 1,
      max: 10_000,
      guests: false,
    },
    /** Minutes a sent message can be edited. `0` turns editing off. */
    edit_minutes: {
      type: "number",
      default: 15,
      max: 10_080,
      unlimited: true,
      guests: false,
    },
    schedule: { type: "boolean", default: true, guests: false },
  },
  files: {
    upload: { type: "boolean", default: true, guests: false },
    /** Megabytes per file; the site's own upload limit still applies. */
    max_size: { type: "number", default: 5, min: 1, max: 100, guests: false },
  },
  global: {
    read: { type: "boolean", default: true, guests: false },
    post: { type: "boolean", default: true, guests: false },
    /** Notify everyone in a group or in the global chat with @all. */
    mention_all: { type: "boolean", default: false, guests: false },
  },
});
