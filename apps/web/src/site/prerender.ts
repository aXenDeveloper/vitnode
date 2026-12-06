import { PLUGIN_SLUGS, pluginPath } from './plugins/slugs.ts'
import { SOLUTION_SLUGS, solutionPath } from './solutions/catalog.ts'

export const PRERENDERED_PATHS = [
  '/',
  '/plugins',
  ...PLUGIN_SLUGS.map(pluginPath),
  '/solutions',
  ...SOLUTION_SLUGS.map(solutionPath),
]
