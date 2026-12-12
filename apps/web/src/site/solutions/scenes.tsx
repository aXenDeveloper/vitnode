import { Pet } from '@vitnode/core/components/pet/pet'
import { ActionSwapButton } from '@vitnode/core/components/ui/action-swap'
import {
  BadgeCheck,
  BookOpen,
  Check,
  ChevronRight,
  Crown,
  FileText,
  GitBranch,
  Languages,
  LockKeyhole,
  Megaphone,
  MessagesSquare,
  RotateCcw,
  Search,
  Send,
  Shield,
  Star,
  Tag,
  Unlock,
} from 'lucide-react'
import { useState } from 'react'

import type { SolutionSlug } from './catalog'

interface SceneProps {
  changed: boolean
}

const Help = ({ changed }: SceneProps) => (
  <div className="vs-paper vs-search">
    <div className="flex items-center gap-3 border-b pb-4 font-medium">
      <Search aria-hidden className="size-5" />
      {changed ? 'Change email' : 'Reset password'}
      <span className="vs-caret" />
    </div>
    <div className="vs-result">
      <BookOpen aria-hidden />
      <span>{changed ? 'Update your email' : 'Get a reset link'}</span>
      <ChevronRight aria-hidden />
    </div>
    <div className="vs-result">
      <MessagesSquare aria-hidden />
      <span>{changed ? 'Verify a new address' : 'Where’s my email?'}</span>
      <ChevronRight aria-hidden />
    </div>
  </div>
)

const Membership = ({ changed }: SceneProps) => (
  <div className="vs-pass">
    <div className="flex items-center justify-between font-semibold">
      <span className="flex items-center gap-2">
        <Crown aria-hidden className="size-5" />
        {changed ? 'Supporter' : 'Free member'}
      </span>
      <BadgeCheck aria-hidden className="size-5" />
    </div>
    <div className="flex items-center gap-3">
      <Pet className="h-16 w-14" state={changed ? 'love' : 'coffee'} />
      <strong className="text-3xl tracking-tight">Tabby</strong>
    </div>
    <div className="flex items-center gap-2 border-t border-current/20 pt-3 text-sm font-medium">
      {changed ? (
        <Unlock aria-hidden className="size-4" />
      ) : (
        <LockKeyhole aria-hidden className="size-4" />
      )}
      Early access {changed ? 'unlocked' : 'locked'}
    </div>
  </div>
)

const Release = ({ changed }: SceneProps) => (
  <div className="vs-paper vs-release">
    <div className="flex items-center gap-2 text-sm">
      <GitBranch aria-hidden className="size-4" />
      tabby / desktop
    </div>
    <div className="flex items-center gap-2 border-t pt-3">
      <Tag aria-hidden className="size-5" />
      <strong className="text-xl tracking-tight">v2.4.0</strong>
      <span className="ml-auto text-sm font-medium">
        {changed ? 'Published' : 'Draft'}
      </span>
    </div>
    <span className="flex items-center gap-2 text-sm">
      <Check aria-hidden className="text-success size-4" />
      Offline mode
    </span>
    <span className="flex items-center gap-2 text-sm">
      <Check aria-hidden className="text-success size-4" />
      Faster startup
    </span>
  </div>
)

const Guild = ({ changed }: SceneProps) => (
  <div className="vs-paper vs-guild">
    <div className="flex items-center gap-2 text-sm font-semibold">
      <Shield aria-hidden className="size-4" />
      Night Owls
    </div>
    <Pet className="h-24 w-21" state={changed ? 'celebrate' : 'sleeping'} />
    <strong className="flex items-center gap-1 text-xl tracking-tight">
      Tabby <Star aria-hidden className="size-4 fill-current text-amber-500" />
    </strong>
    <div className="flex items-center gap-2 text-sm">
      <Megaphone aria-hidden className="size-4" />
      {changed ? 'Officer · Can post' : 'Member · Can read'}
    </div>
  </div>
)

const Edition = ({ changed }: SceneProps) => (
  <div className="vs-edition" lang={changed ? 'pl' : 'en'}>
    <div className="flex items-center justify-between border-b-2 border-current pb-2 text-sm font-medium">
      <span className="flex items-center gap-1">
        <FileText aria-hidden className="size-4" />
        The Daily
      </span>
      {changed ? 'PL' : 'EN'} / 08
    </div>
    <strong className="font-serif text-3xl leading-tight tracking-tight">
      {changed ? 'Miasto o świcie' : 'The city at dawn'}
    </strong>
    <div className="vs-sunrise" />
  </div>
)

const scenes = {
  'help-center': { Picture: Help, action: 'Try another search', Icon: Search },
  'membership-site': {
    Picture: Membership,
    action: 'Try supporter access',
    Icon: Crown,
  },
  'open-source-hub': {
    Picture: Release,
    action: 'Publish sample notes',
    Icon: Send,
  },
  'gaming-guild': { Picture: Guild, action: 'Promote Tabby', Icon: Star },
  'multilingual-magazine': {
    Picture: Edition,
    action: 'Read in Polish',
    Icon: Languages,
  },
} as const

export const Scene = ({ slug }: { slug: SolutionSlug }) => {
  const [changed, setChanged] = useState(false)
  const { Picture, action, Icon } = scenes[slug]
  return (
    <div className="vs-scene" data-solution={slug}>
      <div aria-live="polite" className="vs-art">
        <div className="vs-reveal" key={String(changed)}>
          <Picture changed={changed} />
        </div>
      </div>
      <ActionSwapButton
        className="vs-demo"
        items={[
          { id: 'sample', icon: <Icon aria-hidden />, label: action },
          {
            id: 'changed',
            icon: <RotateCcw aria-hidden />,
            label: 'Reset example',
          },
        ]}
        onValueChange={(value) => setChanged(value === 'changed')}
        size="lg"
        variant="outline"
      />
    </div>
  )
}
