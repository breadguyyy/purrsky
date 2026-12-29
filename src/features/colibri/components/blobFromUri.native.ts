import {asBlob} from '#/lib/api/upload-blob'

export async function colibriBlobFromUri(uri: string): Promise<Blob> {
  try {
    return await asBlob(uri)
  } catch {
    const response = await fetch(uri)
    if (!response.ok) throw new Error('Could not read the selected file')
    return response.blob()
  }
}
