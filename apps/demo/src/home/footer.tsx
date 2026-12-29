import { RouteMessages } from '@vitnode/core/tanstack/i18n'

import { demoMessages } from './config'
import { VitNodeLinks } from './vitnode-links'

export const DemoFooter = () => (
  <RouteMessages namespaces={demoMessages}>
    <footer className="mt-12 border-t">
      <VitNodeLinks className="container mx-auto justify-center px-4 py-4" />
    </footer>
  </RouteMessages>
)
