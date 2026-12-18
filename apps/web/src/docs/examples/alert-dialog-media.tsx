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
import { SignOutIcon } from '@vitnode/core/icons/sign-out'
import { UserMinusIcon } from '@vitnode/core/icons/user-minus'

export default function AlertDialogMediaExample() {
  return (
    <div className="not-prose flex flex-wrap items-center justify-center gap-3">
      <AlertDialog>
        <AlertDialogTrigger
          render={
            <Button variant="outline">
              <SignOutIcon />
              Sign out everywhere
            </Button>
          }
        />
        <AlertDialogContent
          footer={
            <AlertDialogFooter>
              <AlertDialogCancel variant="link">Cancel</AlertDialogCancel>
              <AlertDialogAction>
                <SignOutIcon aria-hidden />
                Sign out
              </AlertDialogAction>
            </AlertDialogFooter>
          }
          size="sm"
        >
          <AlertDialogHeader>
            <AlertDialogMedia aria-hidden>
              <SignOutIcon />
            </AlertDialogMedia>
            <AlertDialogTitle>Sign out of all devices?</AlertDialogTitle>
            <AlertDialogDescription>
              You stay signed in here. Everywhere else needs a fresh login.
            </AlertDialogDescription>
          </AlertDialogHeader>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog>
        <AlertDialogTrigger
          render={
            <Button variant="destructive">
              <UserMinusIcon />
              Ban member
            </Button>
          }
        />
        <AlertDialogContent
          footer={
            <AlertDialogFooter>
              <AlertDialogCancel variant="link">Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive">
                <UserMinusIcon aria-hidden />
                Ban member
              </AlertDialogAction>
            </AlertDialogFooter>
          }
        >
          <AlertDialogHeader>
            <AlertDialogMedia aria-hidden className="text-destructive">
              <UserMinusIcon />
            </AlertDialogMedia>
            <AlertDialogTitle>Ban Tom Becker?</AlertDialogTitle>
            <AlertDialogDescription>
              Tom can&apos;t post, reply or send messages until you lift the
              ban. Existing posts stay visible.
            </AlertDialogDescription>
          </AlertDialogHeader>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
