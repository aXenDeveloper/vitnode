import { TrashIcon } from '@phosphor-icons/react/ssr'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@vitnode/core/components/ui/alert-dialog'
import { Button } from '@vitnode/core/components/ui/button'

export default function AlertDialogExample() {
  return (
    <AlertDialog>
      <AlertDialogTrigger
        render={
          <Button variant="destructive">
            <TrashIcon aria-hidden weight="duotone" />
            Delete thread
          </Button>
        }
      />
      <AlertDialogContent
        footer={
          <AlertDialogFooter>
            <AlertDialogCancel variant="link">Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive">
              <TrashIcon aria-hidden weight="duotone" />
              Delete thread
            </AlertDialogAction>
          </AlertDialogFooter>
        }
      >
        <AlertDialogHeader>
          <AlertDialogMedia aria-hidden className="text-destructive">
            <TrashIcon aria-hidden weight="duotone" />
          </AlertDialogMedia>
          <AlertDialogTitle>Delete this thread?</AlertDialogTitle>
          <AlertDialogDescription>
            All 42 replies go with it. This can&apos;t be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
      </AlertDialogContent>
    </AlertDialog>
  )
}
