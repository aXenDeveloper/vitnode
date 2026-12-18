import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
} from '@vitnode/core/components/ui/attachment'
import { ArrowCounterClockwiseIcon } from '@vitnode/core/icons/arrow-counter-clockwise'
import { FileTextIcon } from '@vitnode/core/icons/file-text'
import { ImageIcon } from '@vitnode/core/icons/image'
import { UploadIcon } from '@vitnode/core/icons/upload'
import { WarningIcon } from '@vitnode/core/icons/warning'
import { XIcon } from '@vitnode/core/icons/x'

import adminDashboardLight from '@/site/home/assets/admin-dashboard-light-800.webp'

export default function AttachmentStatesExample() {
  return (
    <div className="not-prose flex w-full flex-col gap-3">
      <Attachment state="idle">
        <AttachmentMedia>
          <UploadIcon />
        </AttachmentMedia>
        <AttachmentContent>
          <AttachmentTitle>Drop a cover image</AttachmentTitle>
          <AttachmentDescription>idle</AttachmentDescription>
        </AttachmentContent>
      </Attachment>

      <Attachment state="uploading">
        <AttachmentMedia variant="image">
          <img
            alt=""
            decoding="async"
            height={433}
            loading="lazy"
            src={adminDashboardLight}
            width={800}
          />
        </AttachmentMedia>
        <AttachmentContent>
          <AttachmentTitle>community-banner.webp</AttachmentTitle>
          <AttachmentDescription>uploading · 64%</AttachmentDescription>
        </AttachmentContent>
        <AttachmentActions>
          <AttachmentAction aria-label="Cancel community-banner.webp">
            <XIcon />
          </AttachmentAction>
        </AttachmentActions>
      </Attachment>

      <Attachment state="processing">
        <AttachmentMedia>
          <ImageIcon />
        </AttachmentMedia>
        <AttachmentContent>
          <AttachmentTitle>event-photos.zip</AttachmentTitle>
          <AttachmentDescription>
            processing · making thumbnails
          </AttachmentDescription>
        </AttachmentContent>
      </Attachment>

      <Attachment state="done">
        <AttachmentMedia>
          <FileTextIcon />
        </AttachmentMedia>
        <AttachmentContent>
          <AttachmentTitle>forum-rules-2026.pdf</AttachmentTitle>
          <AttachmentDescription>done · 1.2 MB</AttachmentDescription>
        </AttachmentContent>
        <AttachmentActions>
          <AttachmentAction aria-label="Remove forum-rules-2026.pdf">
            <XIcon />
          </AttachmentAction>
        </AttachmentActions>
      </Attachment>

      <Attachment state="error">
        <AttachmentMedia>
          <WarningIcon />
        </AttachmentMedia>
        <AttachmentContent>
          <AttachmentTitle>meetup-recording.mov</AttachmentTitle>
          <AttachmentDescription>
            2 GB is over the 50 MB limit.
          </AttachmentDescription>
        </AttachmentContent>
        <AttachmentActions>
          <AttachmentAction aria-label="Retry meetup-recording.mov">
            <ArrowCounterClockwiseIcon />
          </AttachmentAction>
        </AttachmentActions>
      </Attachment>
    </div>
  )
}
