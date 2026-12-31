import { createFileRoute } from '@tanstack/react-router'
import PresetExample from '@/examples/presets'

export const Route = createFileRoute('/_main/presets')({ component: PresetExample })
