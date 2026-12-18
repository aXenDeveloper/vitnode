// The Worker build can defer this CommonJS package without changing the
// synchronous cache client or any other consumer's Redis imports.
export { createClient } from "redis";
