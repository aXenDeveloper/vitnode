import { PLUGIN_SLUGS, pluginPath } from './plugins/slugs.ts'
import { SOLUTION_SLUGS, solutionPath } from './solutions/catalog.ts'

/** Marketing pages translated into every locale: prerendered once per locale. */
export const PRERENDERED_PATHS = ['/']

/** English-only marketing pages (see `english-only.ts`): prerendered once. */
export const ENGLISH_ONLY_PATHS = [
  '/plugins',
  ...PLUGIN_SLUGS.map(pluginPath),
  '/solutions',
  ...SOLUTION_SLUGS.map(solutionPath),
]
