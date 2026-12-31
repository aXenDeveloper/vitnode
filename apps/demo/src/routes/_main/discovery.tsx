import { createFileRoute } from '@tanstack/react-router'
import DiscoveryExample from '@/examples/discovery'

export const Route = createFileRoute('/_main/discovery')({
  component: DiscoveryExample,
})
