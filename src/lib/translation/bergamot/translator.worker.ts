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
import {type TranslateRequest, type WorkerMessage} from './protocol'

/*
 * Bundled into `public/static/translation/v1/worker.js` by
 * `scripts/build-translation-worker.mjs`. Nothing in the app imports this
 * module; `client.web.ts` loads the worker by URL. Native apps have the engine
 * built in, see `modules/expo-bergamot-translator`.
 *
 * It is a classic worker so that Mozilla's generated engine glue can be loaded
 * with `importScripts`, unmodified and as a file of its own.
 */

const manifest = modelsJson as ModelManifest

/** Next to the worker, and the build `bergamot-translator.js` belongs to. */
const ENGINE_WASM_URL = 'bergamot-translator.wasm'

const CACHE_NAME = 'translation-models'

/** Enough for one pair by way of English. Each takes up to ~200 MB of heap. */
const MAX_LOADED_MODELS = 2

const FILE_ALIGNMENT: Record<ModelFileType, number> = {
  model: 256,
  lex: 64,
  vocab: 64,
  srcvocab: 64,
  trgvocab: 64,
}

/** Marian options, as Firefox sets them. The engine wants the indentation. */
const MODEL_CONFIG = `
            beam-size: 1
            normalize: 1.0
            word-penalty: 0
            max-length-break: 128
            mini-batch-words: 1024
            workspace: 128
            max-length-factor: 2.0
            skip-cost: true
            cpu-threads: 0
            quiet: true
            quiet-translation: true
            gemm-precision: int8shiftAlphaAll
            alignment: soft
            `

/** Embind objects live in the wasm heap until they are deleted. */
type Handle = {delete: () => void}
type AlignedMemory = Handle & {getByteArrayView: () => Uint8Array}
type AlignedMemoryList = Handle & {push_back: (memory: AlignedMemory) => void}
type TranslationModel = Handle & {readonly __brand: 'TranslationModel'}
type VectorString = Handle & {push_back: (text: string) => void}
type VectorResponseOptions = Handle & {
  push_back: (options: {
    qualityScores: boolean
    alignment: boolean
    html: boolean
  }) => void
}
type VectorResponse = Handle & {
  size: () => number
  get: (index: number) => Handle & {getTranslatedText: () => string}
}
type BlockingService = Handle & {
  translate: (
    model: TranslationModel,
    messages: VectorString,
    options: VectorResponseOptions,
  ) => VectorResponse
  translateViaPivoting: (
    first: TranslationModel,
    second: TranslationModel,
    messages: VectorString,
    options: VectorResponseOptions,
  ) => VectorResponse
}

type Bergamot = {
  AlignedMemory: new (size: number, alignment: number) => AlignedMemory
  AlignedMemoryList: new () => AlignedMemoryList
  TranslationModel: new (
    source: string,
    target: string,
    config: string,
    model: AlignedMemory,
    lex: AlignedMemory,
    vocabs: AlignedMemoryList,
    qualityModel: null,
  ) => TranslationModel
  VectorString: new () => VectorString
  VectorResponseOptions: new () => VectorResponseOptions
  BlockingService: new (options: {cacheSize: number}) => BlockingService
}

declare function importScripts(...urls: string[]): void
declare function loadBergamot(options: {
  INITIAL_MEMORY: number
  wasmBinary: ArrayBuffer
  print: (message: string) => void
  onAbort: (reason: unknown) => void
  onRuntimeInitialized: () => void
}): Bergamot

type WorkerScope = {
  postMessage: (message: WorkerMessage) => void
  onmessage: ((event: {data: TranslateRequest}) => void) | null
}

const scope = globalThis as unknown as WorkerScope

async function fetchOk(url: string): Promise<Response> {
  let res: Response
  try {
    res = await fetch(url)
  } catch (e) {
    throw new TranslatorError('network', `${url}: ${String(e)}`)
  }
  if (!res.ok) throw new TranslatorError('network', `${url}: ${res.status}`)
  return res
}

/** Null on insecure origins, which have no Cache Storage. */
async function openCache(): Promise<Cache | null> {
  try {
    return await caches.open(CACHE_NAME)
  } catch {
    return null
  }
}

/** Storage being full costs a download next time, not this translation. */
async function store(cache: Cache | null, url: string, body: BodyInit) {
  try {
    await cache?.put(url, new Response(body))
  } catch (e) {
    console.warn('Could not store translation data', e)
  }
}

/**
 * Files are stored under their hash, so one that is the same in the next
 * revision of the manifest is not downloaded again.
 */
function cacheKey({sha256}: ModelFile) {
  return new URL(`models/${sha256}`, location.href).href
}

/** Drops stored files that the manifest no longer lists. */
async function pruneCache() {
  const cache = await openCache()
  if (!cache) return
  const current = new Set(Object.values(manifest.models).flat().map(cacheKey))
  current.add(new URL(ENGINE_WASM_URL, location.href).href)
  for (const {url} of await cache.keys()) {
    if (!current.has(url)) await cache.delete(url)
  }
}

async function downloadFile(
  file: ModelFile,
  onBytes: (count: number) => void,
): Promise<Uint8Array<ArrayBuffer>> {
  const url = modelFileUrl(manifest, file)
  const res = await fetchOk(url)
  const bytes = new Uint8Array(file.size)
  let length = 0
  try {
    const reader = res.body!.getReader()
    for (;;) {
      const {done, value} = await reader.read()
      if (done) break
      bytes.set(value, length)
      length += value.length
      onBytes(value.length)
    }
  } catch (e) {
    throw new TranslatorError('network', `${url}: ${String(e)}`)
  }
  // `crypto.subtle` only exists on secure origins. Production is one.
  const digest = await crypto.subtle?.digest('SHA-256', bytes)
  if (length !== file.size || (digest && toHex(digest) !== file.sha256)) {
    throw new TranslatorError('network', `${url}: incomplete or altered`)
  }
  return bytes
}

function toHex(buffer: ArrayBuffer) {
  return Array.from(new Uint8Array(buffer), byte =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}

/** Reads the files from storage, downloading the missing ones. */
async function loadFiles(
  files: ModelFile[],
): Promise<Map<ModelFile, Uint8Array>> {
  const cache = await openCache()
  const contents = new Map<ModelFile, Uint8Array>()
  const missing: ModelFile[] = []
  await Promise.all(
    files.map(async file => {
      const cached = await cache?.match(cacheKey(file))
      if (cached) {
        contents.set(file, new Uint8Array(await cached.arrayBuffer()))
      } else {
        missing.push(file)
      }
    }),
  )
  if (missing.length === 0) return contents

  const total = missing.reduce((sum, {size}) => sum + size, 0)
  let received = 0
  let lastPercent = -1
  const onBytes = (count: number) => {
    received += count
    const percent = Math.floor((received / total) * 100)
    if (percent === lastPercent) return
    lastPercent = percent
    scope.postMessage({type: 'download', progress: percent / 100})
  }
  try {
    await Promise.all(
      missing.map(async file => {
        const bytes = await downloadFile(file, onBytes)
        await store(cache, cacheKey(file), bytes)
        contents.set(file, bytes)
      }),
    )
  } finally {
    scope.postMessage({type: 'download', progress: null})
  }
  return contents
}

type Engine = {bergamot: Bergamot; service: BlockingService}

let enginePromise: Promise<Engine> | null = null

function loadEngine(): Promise<Engine> {
  enginePromise ??= (async () => {
    // Never goes stale: a new engine gets a new directory, so a new URL.
    const cache = await openCache()
    const cached = await cache?.match(ENGINE_WASM_URL)
    const wasmBinary = await (
      cached ?? (await fetchOk(ENGINE_WASM_URL))
    ).arrayBuffer()
    if (!cached) await store(cache, ENGINE_WASM_URL, wasmBinary)
    const bergamot = await new Promise<Bergamot>((resolve, reject) => {
      const instance = loadBergamot({
        INITIAL_MEMORY: 40 * 1024 * 1024,
        wasmBinary,
        print: () => {},
        onAbort: reason =>
          reject(new Error(`Translation engine aborted: ${String(reason)}`)),
        // Deferred because it may run before `instance` is assigned.
        onRuntimeInitialized: () => queueMicrotask(() => resolve(instance)),
      })
    })
    return {bergamot, service: new bergamot.BlockingService({cacheSize: 0})}
  })().catch(e => {
    enginePromise = null
    throw e
  })
  return enginePromise
}

/** Models in the engine, least recently used first. */
const loadedModels = new Map<string, TranslationModel>()

function createModel(
  bergamot: Bergamot,
  {source, target, files}: Model,
  contents: Map<ModelFile, Uint8Array>,
): TranslationModel {
  const handles: Handle[] = []
  const allocate = (file: ModelFile) => {
    const bytes = contents.get(file)!
    const memory = new bergamot.AlignedMemory(
      bytes.length,
      FILE_ALIGNMENT[file.type],
    )
    handles.push(memory)
    memory.getByteArrayView().set(bytes)
    return memory
  }
  const ofType = (type: ModelFileType) => files.find(f => f.type === type)
  try {
    const vocabs = new bergamot.AlignedMemoryList()
    handles.push(vocabs)
    for (const file of [
      ofType('vocab'),
      ofType('srcvocab'),
      ofType('trgvocab'),
    ]) {
      if (file) vocabs.push_back(allocate(file))
    }
    return new bergamot.TranslationModel(
      source,
      target,
      MODEL_CONFIG,
      allocate(ofType('model')!),
      allocate(ofType('lex')!),
      vocabs,
      null,
    )
  } finally {
    // The model has taken the memory over; these are only our handles to it.
    for (const handle of handles) handle.delete()
  }
}

async function loadModels(
  bergamot: Bergamot,
  route: Model[],
): Promise<TranslationModel[]> {
  const keyOf = (model: Model) => `${model.source}>${model.target}`
  const missing = route.filter(model => !loadedModels.has(keyOf(model)))
  const contents = await loadFiles(missing.flatMap(({files}) => files))

  // Move what this route uses to the recent end, then make room for the rest.
  for (const model of route) {
    const loaded = loadedModels.get(keyOf(model))
    if (!loaded) continue
    loadedModels.delete(keyOf(model))
    loadedModels.set(keyOf(model), loaded)
  }
  for (const [key, model] of loadedModels) {
    if (loadedModels.size + missing.length <= MAX_LOADED_MODELS) break
    loadedModels.delete(key)
    model.delete()
  }
  for (const model of missing) {
    loadedModels.set(keyOf(model), createModel(bergamot, model, contents))
  }
  return route.map(model => loadedModels.get(keyOf(model))!)
}

function runModels(
  {bergamot, service}: Engine,
  [first, second]: TranslationModel[],
  texts: string[],
): string[] {
  const messages = new bergamot.VectorString()
  const options = new bergamot.VectorResponseOptions()
  for (const text of texts) {
    messages.push_back(text)
    options.push_back({qualityScores: false, alignment: false, html: false})
  }
  const responses = second
    ? service.translateViaPivoting(first, second, messages, options)
    : service.translate(first, messages, options)
  const results = texts.map((_, i) => {
    const response = responses.get(i)
    const text = response.getTranslatedText()
    response.delete()
    return text
  })
  responses.delete()
  messages.delete()
  options.delete()
  return results
}

async function translate({text, source, target}: TranslateRequest) {
  const from = toModelLanguage(source)
  const to = toModelLanguage(target)
  const route = planRoute(manifest, from, to)
  if (!route) throw new TranslatorError('unsupported', `${from} to ${to}`)

  const engine = await loadEngine()
  const models = await loadModels(engine.bergamot, route)
  try {
    /*
     * The engine joins lines and breaks on empty input, so each line that has
     * text is a message of its own and the layout is put back afterwards.
     */
    const lines = text.split('\n').map(line => line.trim())
    const translated = runModels(engine, models, lines.filter(Boolean))
    let next = 0
    return lines.map(line => (line ? translated[next++] : '')).join('\n')
  } catch (e) {
    // The heap is in an unknown state after a wasm trap; start over next time.
    enginePromise = null
    loadedModels.clear()
    throw e
  }
}

importScripts('bergamot-translator.js')

/** One at a time: the engine is synchronous and requests share its models. */
let queue: Promise<void> = pruneCache().catch(e => {
  console.warn('Could not clean up translation data', e)
})

scope.onmessage = ({data: request}) => {
  queue = queue.then(async () => {
    try {
      const text = await translate(request)
      scope.postMessage({type: 'result', id: request.id, text})
    } catch (e) {
      scope.postMessage({
        type: 'error',
        id: request.id,
        code: e instanceof TranslatorError ? e.code : 'failed',
        message: e instanceof Error ? e.message : String(e),
      })
    }
  })
}
