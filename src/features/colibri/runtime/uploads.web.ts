import {type AttachmentView} from '@colibri-social/sdk'
import {type ColibriClient} from '@colibri-social/sdk/client'

import {
  type ColibriUploadInput,
  type ColibriUploadOptions,
} from './uploadTypes'

async function toFile(input: ColibriUploadInput): Promise<File> {
  if (input.file) return input.file
  const response = await fetch(input.uri)
  const blob = await response.blob()
  return new File([blob], input.name || 'attachment', {
    type: input.mimeType || blob.type,
  })
}

async function measure(
  file: Blob,
  url: string,
  _mimeType: string,
): Promise<{width: number; height: number} | undefined> {
  if (!file.type.startsWith('image/')) return undefined
  const {promise, resolve} = Promise.withResolvers<
    {width: number; height: number} | undefined
  >()
  const image = new Image()
  image.onload = () =>
    resolve(
      image.naturalWidth && image.naturalHeight
        ? {width: image.naturalWidth, height: image.naturalHeight}
        : undefined,
    )
  image.onerror = () => resolve(undefined)
  image.src = url
  return promise
}

export async function uploadColibriAttachment(
  client: ColibriClient,
  input: ColibriUploadInput,
  options: ColibriUploadOptions = {},
): Promise<AttachmentView> {
  const file = await toFile(input)
  const view = await client.uploads.attach(file, {
    space: options.space,
    destination: options.destination,
    name: input.name || file.name,
    onProgress: options.onProgress,
    measure,
  })
  return {
    ...view,
    ...(input.alt ? {alt: input.alt} : {}),
    ...(input.spoiler ? {spoiler: true} : {}),
  }
}
