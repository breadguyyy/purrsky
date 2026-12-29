import {type AttachmentView, type SpaceRef} from '@colibri-social/sdk'
import {type ColibriClient} from '@colibri-social/sdk/client'

export type ColibriUploadInput = {
  uri: string
  name?: string
  mimeType?: string
  size?: number
  width?: number
  height?: number
  /** Browser-only picked File, when the picker already returned one. */
  file?: File
  alt?: string
  spoiler?: boolean
}

export type ColibriUploadOptions = {
  space?: SpaceRef
  destination?: 'repo'
  onProgress?: (fraction: number) => void
}

export type ColibriUploader = (
  client: ColibriClient,
  input: ColibriUploadInput,
  options?: ColibriUploadOptions,
) => Promise<AttachmentView>
