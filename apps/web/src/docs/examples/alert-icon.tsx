import { HardDriveIcon } from '@phosphor-icons/react/ssr'
import { Alert, AlertTitle } from '@vitnode/core/components/ui/alert'

export default function AlertIcon() {
  return (
    <div className="not-prose flex w-full flex-col gap-4">
      <Alert
        icon={<HardDriveIcon aria-hidden weight="duotone" />}
        variant="info"
      >
        <AlertTitle>Storage is connected</AlertTitle>
      </Alert>
      <Alert icon={null} variant="success">
        <AlertTitle>Backup finished, no icon needed</AlertTitle>
      </Alert>
    </div>
  )
}
