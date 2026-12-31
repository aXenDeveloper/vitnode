import type { ZodType } from "zod";

/** Pure JSON wire schemas. Keep this module and plugin contracts browser-safe. */
export interface ResourceContract<Input, Data, Payload = Input> {
  input: ZodType<Input, Payload>;
  output: ZodType<Data>;
}
