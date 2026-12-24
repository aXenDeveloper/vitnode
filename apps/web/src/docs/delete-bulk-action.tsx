import { TrashIcon } from '@phosphor-icons/react/ssr'
import { useDataTableSelection } from '@vitnode/core/components/table/selection'
import { Button } from '@vitnode/core/components/ui/button'
import { toast } from 'sonner'

export const DeleteBulkAction = ({
  onDelete,
}: {
  onDelete?: (ids: ReadonlySet<number | string>) => void
}) => {
  const { clear, selected } = useDataTableSelection()

  return (
    <Button
      onClick={() => {
        onDelete?.(new Set(selected))
        toast.success(
          `${selected.length} ${selected.length === 1 ? 'member' : 'members'} deleted`,
          { description: `IDs: ${selected.join(', ')}` },
        )
        clear()
      }}
      size="sm"
      variant="destructive"
    >
      <TrashIcon aria-hidden weight="duotone" />
      Delete members
    </Button>
  )
}
