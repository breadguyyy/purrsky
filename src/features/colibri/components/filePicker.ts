import {pickFile} from '#/features/drive/pickFile'

export {colibriBlobFromUri} from './blobFromUri'

export async function pickColibriFile() {
  return pickFile()
}
