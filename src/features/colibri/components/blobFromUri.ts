export async function colibriBlobFromUri(uri: string): Promise<Blob> {
  const response = await fetch(uri)
  if (!response.ok) throw new Error('Could not read the selected file')
  return response.blob()
}
