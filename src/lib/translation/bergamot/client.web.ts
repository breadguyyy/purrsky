import {setDownloadProgress} from './downloadProgress'
import {TranslatorError} from './errors'
import {type TranslateRequest, type WorkerMessage} from './protocol'

/**
 * Built by `scripts/build-translation-worker.mjs`, which also explains the
 * version in the path.
 */
const WORKER_URL = '/static/translation/v1/worker.js'

/** The engine holds hundreds of megabytes; coming back takes about a second. */
const IDLE_TIMEOUT_MS = 60e3

type Pending = {
  resolve: (text: string) => void
  reject: (error: TranslatorError) => void
}

let worker: Worker | null = null
let idleTimer: ReturnType<typeof setTimeout> | undefined
let nextId = 1
const pending = new Map<number, Pending>()

function closeWorker() {
  worker?.terminate()
  worker = null
  setDownloadProgress(null)
}

function settle(id: number): Pending | undefined {
  const entry = pending.get(id)
  pending.delete(id)
  if (pending.size === 0) {
    clearTimeout(idleTimer)
    idleTimer = setTimeout(closeWorker, IDLE_TIMEOUT_MS)
  }
  return entry
}

function openWorker(): Worker {
  const next = new Worker(WORKER_URL)
  next.onmessage = ({data: message}: MessageEvent<WorkerMessage>) => {
    switch (message.type) {
      case 'download':
        setDownloadProgress(message.progress)
        return
      case 'result':
        settle(message.id)?.resolve(message.text)
        return
      case 'error':
        settle(message.id)?.reject(
          new TranslatorError(message.code, message.message),
        )
        return
    }
  }
  // It failed to load, or an exception got out. Nothing will be answered.
  next.onerror = event => {
    closeWorker()
    const error = new TranslatorError(
      'failed',
      event.message || 'The translation worker failed to load',
    )
    for (const id of [...pending.keys()]) settle(id)?.reject(error)
  }
  return next
}

/** Translates text on the device, downloading the models it needs first. */
export function requestTranslation(
  request: Omit<TranslateRequest, 'id'>,
): Promise<string> {
  clearTimeout(idleTimer)
  const id = nextId++
  return new Promise((resolve, reject) => {
    pending.set(id, {resolve, reject})
    worker ??= openWorker()
    worker.postMessage({...request, id})
  })
}
