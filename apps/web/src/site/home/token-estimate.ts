/** Illustrative Content Engine comparison shared by the hero and the plugin builder. */
const manual = 2800
const plugin = 35
const context = 2700
const density = 10
const before = context + manual * density
const after = context + plugin * density

export const tokenEstimate = {
  manual,
  plugin,
  context,
  density,
  before,
  after,
  percent: Math.round((1 - after / before) * 100),
}
