import {type ColibriUploader} from './uploadTypes'

export type {
  ColibriUploader,
  ColibriUploadInput,
  ColibriUploadOptions,
} from './uploadTypes'

/**
 * Uploads a picked local file and returns an attachment view. The web and
 * native implementations differ because only the browser has object URLs and
 * only native has file:// URIs that must be read before upload.
 */
export const uploadColibriAttachment: ColibriUploader = () =>
  Promise.reject(
    new Error('Colibri uploads are not available on this platform'),
  )
