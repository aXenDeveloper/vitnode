import type { ContentId } from "./ids";

export const contentIdKey = (id: ContentId): string => String(id);
