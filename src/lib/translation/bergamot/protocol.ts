/** Protocol between the web app and the translation worker. */

import {type TranslatorErrorCode} from './errors'

export type TranslateRequest = {
  id: number
  text: string
  /** BCP 47 tag. */
  source: string
  /** BCP 47 tag. */
  target: string
}

export type WorkerMessage =
  /** Model download progress in `[0, 1]`, or null once nothing is downloading. */
  | {type: 'download'; progress: number | null}
  | {type: 'result'; id: number; text: string}
  | {type: 'error'; id: number; code: TranslatorErrorCode; message: string}
