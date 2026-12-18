import { useDataTableSelection } from '@vitnode/core/components/table/selection'
import { Button } from '@vitnode/core/components/ui/button'
import { TrashIcon } from '@vitnode/core/icons/trash'
import { toast } from 'sonner'

export const DeleteBulkAction = () => {
  const { clear, selected } = useDataTableSelection()

  return (
    <Button
      onClick={() => {
        toast.success(
          `Deleted ${selected.length} row(s): ${selected.join(', ')}`,
        )
        clear()
      }}
      size="sm"
      variant="destructive"
    >
      <TrashIcon />
      Delete
    </Button>
  )
}
