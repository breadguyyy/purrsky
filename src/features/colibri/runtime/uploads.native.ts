import {Image} from 'react-native'
import {type AttachmentView} from '@colibri-social/sdk'
import {type ColibriClient} from '@colibri-social/sdk/client'

import {asBlob} from '#/lib/api/upload-blob'
import {
  type ColibriUploadInput,
  type ColibriUploadOptions,
} from './uploadTypes'

async function imageSize(
  uri: string,
): Promise<{width: number; height: number} | undefined> {
  const {promise, resolve} = Promise.withResolvers<
    {width: number; height: number} | undefined
  >()
  Image.getSize(
    uri,
    (width, height) => resolve(width && height ? {width, height} : undefined),
    () => resolve(undefined),
  )
  return promise
}

export async function uploadColibriAttachment(
  client: ColibriClient,
  input: ColibriUploadInput,
  options: ColibriUploadOptions = {},
): Promise<AttachmentView> {
  const blob = await asBlob(input.uri)
  const name = input.name || 'attachment'
  const dimensions =
    input.width && input.height
      ? {width: input.width, height: input.height}
      : input.mimeType?.startsWith('image/')
        ? await imageSize(input.uri)
        : undefined
  const blobRef =
    options.destination === 'repo'
      ? await client.records.repo.upload(blob)
      : await client.records.upload(blob, {space: options.space})

  client.uploads.attachments.remember(input.uri, {
    blob: blobRef,
    name,
    width: dimensions?.width,
    height: dimensions?.height,
    spoiler: input.spoiler,
    alt: input.alt,
  })
  options.onProgress?.(1)
  return {
    url: input.uri as AttachmentView['url'],
    name,
    mimeType: (input.mimeType ||
      blob.type ||
      'application/octet-stream'),
    size: blob.size,
    width: dimensions?.width,
    height: dimensions?.height,
    spoiler: input.spoiler,
    alt: input.alt,
  }
}
