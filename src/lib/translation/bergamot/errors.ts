export type TranslatorErrorCode =
  /** Mozilla has no model for this pair, not even by way of English. */
  | 'unsupported'
  /** The models could not be downloaded. */
  | 'network'
  | 'failed'

export class TranslatorError extends Error {
  code: TranslatorErrorCode
  constructor(code: TranslatorErrorCode, message: string) {
    super(message)
    this.code = code
  }
}
