import {Directory, File, Paths} from 'expo-file-system'
import BergamotTranslator, {
  type ModelFiles,
} from '@bsky.app/expo-bergamot-translator'

import {logger} from '#/logger'
import {setDownloadProgress} from './downloadProgress'
import {TranslatorError} from './errors'
import {
  type Model,
  type ModelFile,
  type ModelFileType,
  modelFileUrl,
  type ModelManifest,
  planRoute,
  toModelLanguage,
} from './models'
import modelsJson from './models.json'
import {translateBySentence} from './sentences'

const manifest = modelsJson as ModelManifest

/** The engine holds hundreds of megabytes; coming back takes about a second. */
const IDLE_TIMEOUT_MS = 60e3

/** A cache: the system may empty it, and it is not backed up. */
const directory = new Directory(Paths.cache, 'translation-models')

/** Named by hash, so an update of the manifest only downloads what changed. */
function localFile({sha256}: ModelFile) {
  return new File(directory, sha256)
}

let isPrepared = false

/** Drops files that the manifest no longer lists, and unfinished downloads. */
function prepareDirectory() {
  if (isPrepared) return
  directory.create({intermediates: true, idempotent: true})
  const current = new Set(
    Object.values(manifest.models).flatMap(files =>
      files.map(({sha256}) => sha256),
    ),
  )
  for (const entry of directory.list()) {
    if (!current.has(entry.name)) entry.delete()
  }
  isPrepared = true
}

async function downloadFile(
  file: ModelFile,
  onProgress: (bytesWritten: number) => void,
) {
  const url = modelFileUrl(manifest, file)
  const partial = new File(directory, `${file.sha256}.partial`)
  try {
    await File.downloadFileAsync(url, partial, {
      idempotent: true,
      onProgress: ({bytesWritten}) => onProgress(bytesWritten),
    })
  } catch (e) {
    throw new TranslatorError('network', `${url}: ${String(e)}`)
  }
  if ((await BergamotTranslator!.sha256Async(partial.uri)) !== file.sha256) {
    partial.delete()
    throw new TranslatorError('network', `${url}: incomplete or altered`)
  }
  await partial.move(localFile(file))
}

async function downloadMissing(files: ModelFile[]) {
  const missing = files.filter(file => !localFile(file).exists)
  if (missing.length === 0) return
  const total = missing.reduce((sum, {size}) => sum + size, 0)
  const written = new Map<ModelFile, number>()
  setDownloadProgress(0)
  try {
    await Promise.all(
      missing.map(file =>
        downloadFile(file, bytes => {
          written.set(file, bytes)
          let sum = 0
          for (const count of written.values()) sum += count
          setDownloadProgress(Math.min(sum / total, 1))
        }),
      ),
    )
  } finally {
    setDownloadProgress(null)
  }
}

function toModelFiles({files}: Model): ModelFiles {
  const uriOf = (type: ModelFileType) => {
    const file = files.find(f => f.type === type)
    return file && localFile(file).uri
  }
  const vocab = uriOf('vocab')
  return {
    model: uriOf('model')!,
    lex: uriOf('lex')!,
    sourceVocab: vocab ?? uriOf('srcvocab')!,
    targetVocab: vocab ?? uriOf('trgvocab')!,
  }
}

async function translate({
  text,
  source,
  target,
}: {
  text: string
  source: string
  target: string
}): Promise<string> {
  const module = BergamotTranslator
  if (!module?.isAvailable) {
    throw new TranslatorError('failed', 'The engine is not available')
  }
  const from = toModelLanguage(source)
  const to = toModelLanguage(target)
  const route = planRoute(manifest, from, to)
  if (!route) throw new TranslatorError('unsupported', `${from} to ${to}`)

  prepareDirectory()
  await downloadMissing(route.flatMap(({files}) => files))
  return translateBySentence({
    text,
    target: to,
    split: line => module.splitSentences(line, from),
    translate: sentences =>
      module.translateAsync(route.map(toModelFiles), sentences),
  })
}

let idleTimer: ReturnType<typeof setTimeout> | undefined
let activeCount = 0

/** One at a time, so that two posts do not download the same model twice. */
let queue: Promise<unknown> = Promise.resolve()

/** Translates text on the device, downloading the models it needs first. */
export function requestTranslation(request: {
  text: string
  /** BCP 47 tag. */
  source: string
  /** BCP 47 tag. */
  target: string
}): Promise<string> {
  clearTimeout(idleTimer)
  activeCount++
  const result = queue
    .then(() => translate(request))
    .finally(() => {
      activeCount--
      if (activeCount > 0) return
      idleTimer = setTimeout(() => {
        BergamotTranslator?.unloadAsync().catch((e: unknown) => {
          logger.error('Could not unload the translation engine', {
            safeMessage: e,
          })
        })
      }, IDLE_TIMEOUT_MS)
    })
  queue = result.catch(() => {})
  return result
}
