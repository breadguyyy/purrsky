import {requireOptionalNativeModule} from 'expo-modules-core'

/** `file://` URIs of one language direction's files. */
export type ModelFiles = {
  model: string
  lex: string
  sourceVocab: string
  /** The same URI as `sourceVocab` when the two languages share one. */
  targetVocab: string
}

type BergamotTranslator = {
  /** False on devices the engine is not built for, such as 32-bit ones. */
  isAvailable: boolean
  /**
   * Splits text into sentences with the platform's rules for `language`, a BCP
   * 47 tag. They may have whitespace around them.
   */
  splitSentences(text: string, language: string): string[]
  /** Hex SHA-256 of a file. */
  sha256Async(uri: string): Promise<string>
  /**
   * Translates sentences with one model, or with two in a row. Models stay in
   * memory for the next call. Calls run one at a time.
   */
  translateAsync(route: ModelFiles[], sentences: string[]): Promise<string[]>
  /** Frees the memory the models take up. */
  unloadAsync(): Promise<void>
}

/** Null in builds from before the module was added. */
export default requireOptionalNativeModule<BergamotTranslator>(
  'ExpoBergamotTranslator',
)
