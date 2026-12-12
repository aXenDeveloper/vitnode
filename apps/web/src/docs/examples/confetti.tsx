import { Button } from '@vitnode/core/components/ui/button'
import { confetti } from '@vitnode/core/components/ui/confetti'
import { PartyPopperIcon } from 'lucide-react'

export default function ConfettiExample() {
  return (
    <div className="not-prose flex items-center justify-center">
      <Button
        onClick={(event) => void confetti({ origin: event.currentTarget })}
      >
        <PartyPopperIcon aria-hidden />
        Celebrate
      </Button>
    </div>
  )
}
