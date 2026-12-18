import { DownloadIcon, PlusIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@vitnode/core/components/ui/button'
import { PageTitle } from '@vitnode/core/components/ui/page-title'

export default function PageTitleActionsExample() {
  return (
    <PageTitle
      className="not-prose mb-0 w-full"
      desc="Everything published on the site, newest first."
      h2="Blog posts"
    >
      <Button variant="outline">
        <DownloadIcon aria-hidden weight="duotone" />
        Export
      </Button>
      <Button>
        <PlusIcon aria-hidden weight="duotone" />
        New post
      </Button>
    </PageTitle>
  )
}
