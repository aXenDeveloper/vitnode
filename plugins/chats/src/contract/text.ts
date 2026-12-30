import { z } from "zod";

/** Text Postgres and JSON can hold: no NUL character and no half of an emoji. */
export const cleanText = (text: string): string =>
  text.replaceAll("\0", "").toWellFormed();

/** A string a person or a browser made up, made safe to store with {@link cleanText}. */
export const zodText = () => z.string().overwrite(cleanText);
