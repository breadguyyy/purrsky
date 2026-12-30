/** Languages that put no space between sentences. */
const SPACELESS_LANGUAGES = ['ja', 'zh-Hans', 'zh-Hant']

/**
 * Translates text one sentence at a time, which is what the models are trained
 * on, and puts it back together line by line. The web build of the engine does
 * the same inside its worker.
 */
export async function translateBySentence({
  text,
  target,
  split,
  translate,
}: {
  text: string
  /** Language code from `toModelLanguage`. */
  target: string
  split: (line: string) => string[]
  translate: (sentences: string[]) => Promise<string[]>
}): Promise<string> {
  const lines = text.split('\n').map(line =>
    split(line)
      .map(sentence => sentence.trim())
      .filter(Boolean),
  )
  const translated = await translate(lines.flat())
  const separator = SPACELESS_LANGUAGES.includes(target) ? '' : ' '
  let next = 0
  return lines
    .map(sentences => sentences.map(() => translated[next++]).join(separator))
    .join('\n')
}
