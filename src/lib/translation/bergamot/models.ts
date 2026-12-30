/** Picks the translation models for a language pair out of `models.json`. */

/** In a language's own files the vocabulary is shared or one per side. */
export type ModelFileType = 'model' | 'lex' | 'vocab' | 'srcvocab' | 'trgvocab'

export type ModelFile = {
  type: ModelFileType
  /** Path in the model repository. */
  path: string
  size: number
  sha256: string
}

/** Written by `scripts/build-translation-worker.mjs`. */
export type ModelManifest = {
  repository: string
  /** Commit of the repository that the files are read from. */
  revision: string
  /** Keyed by `source>target`. */
  models: Record<string, ModelFile[]>
}

export function modelFileUrl(
  {repository, revision}: ModelManifest,
  {path}: ModelFile,
): string {
  return `https://huggingface.co/${repository}/resolve/${revision}/${path}`
}

export type Model = {
  source: string
  target: string
  files: ModelFile[]
}

const PIVOT_LANGUAGE = 'en'

const LANGUAGE_ALIASES: Record<string, string> = {
  no: 'nb',
  nn: 'nb',
  iw: 'he',
  in: 'id',
}

/** Maps a BCP 47 tag to the language codes used in the manifest. */
export function toModelLanguage(tag: string): string {
  const [language = '', ...subtags] = tag.toLowerCase().split('-')
  if (language === 'zh') {
    const isTraditional =
      subtags.includes('hant') ||
      (!subtags.includes('hans') &&
        subtags.some(subtag => ['tw', 'hk', 'mo'].includes(subtag)))
    return isTraditional ? 'zh-Hant' : 'zh-Hans'
  }
  return LANGUAGE_ALIASES[language] ?? language
}

function findModel(
  {models}: ModelManifest,
  source: string,
  target: string,
): Model | null {
  const files = models[`${source}>${target}`]
  return files ? {source, target, files} : null
}

/**
 * The models that take `source` to `target`: one where a direct model exists,
 * two by way of English, or null when the pair cannot be translated. Expects
 * codes from `toModelLanguage`.
 */
export function planRoute(
  manifest: ModelManifest,
  source: string,
  target: string,
): [Model] | [Model, Model] | null {
  const direct = findModel(manifest, source, target)
  if (direct) return [direct]
  if (source === target) return null
  const first = findModel(manifest, source, PIVOT_LANGUAGE)
  const second = findModel(manifest, PIVOT_LANGUAGE, target)
  return first && second ? [first, second] : null
}
