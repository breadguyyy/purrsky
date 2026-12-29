import {type GifView} from '@colibri-social/sdk'

export type GifPickerProps = {
  onSelect: (gif: GifView) => void
  /** Called on web once the popup is gone, to put focus somewhere useful. */
  onClosed?: () => void
}
