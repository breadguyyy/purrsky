import {pickSourceLanguage} from '#/lib/translation/bergamot'
import {planRoute, toModelLanguage} from '#/lib/translation/bergamot/models'
import {translateBySentence} from '#/lib/translation/bergamot/sentences'
import {resolveTranslationEngine} from '#/lib/translation/engine'

jest.mock('#/lib/translation/bergamot/client', () => ({
  requestTranslation: jest.fn(),
}))

function describeRoute(pairs: string[], from: string, to: string) {
  const manifest = {
    repository: '',
    revision: '',
    models: Object.fromEntries(pairs.map(pair => [pair, []])),
  }
  return planRoute(manifest, from, to)?.map(
    ({source, target}) => `${source}>${target}`,
  )
}

describe('planRoute', () => {
  it('goes by way of English only without a direct model', () => {
    const pairs = ['es>en', 'en>ja']
    expect(describeRoute(pairs, 'es', 'en')).toEqual(['es>en'])
    expect(describeRoute(pairs, 'es', 'ja')).toEqual(['es>en', 'en>ja'])
    expect(describeRoute([...pairs, 'es>ja'], 'es', 'ja')).toEqual(['es>ja'])
  })

  it('has no route when either half is missing or nothing would change', () => {
    const pairs = ['es>en', 'en>ja', 'en>es']
    expect(describeRoute(pairs, 'ja', 'es')).toBeUndefined()
    expect(describeRoute(pairs, 'es', 'ko')).toBeUndefined()
    expect(describeRoute(pairs, 'en', 'ko')).toBeUndefined()
    expect(describeRoute(pairs, 'es', 'es')).toBeUndefined()
  })
})

test.each([
  ['pt-BR', 'pt'],
  ['zh', 'zh-Hans'],
  ['zh-TW', 'zh-Hant'],
  ['zh-Hant-HK', 'zh-Hant'],
  ['zh-Hans-HK', 'zh-Hans'],
  ['no', 'nb'],
])('toModelLanguage(%s) is %s', (tag, expected) => {
  expect(toModelLanguage(tag)).toBe(expected)
})

describe('pickSourceLanguage', () => {
  const spanish =
    'Hoy hemos ido a la playa con toda la familia y nos lo hemos pasado muy bien'

  it('trusts a confident guess over a wrong tag', () => {
    expect(
      pickSourceLanguage({
        text: spanish,
        expectedTargetLanguage: 'en',
        possibleSourceLanguages: ['fr'],
      }),
    ).toBe('es')
  })

  it('never picks the target language on its own', () => {
    expect(
      pickSourceLanguage({
        text: spanish,
        expectedTargetLanguage: 'es',
        possibleSourceLanguages: ['es-MX', 'ca'],
      }),
    ).toBe('ca')
    expect(
      pickSourceLanguage({
        text: spanish,
        expectedTargetLanguage: 'es',
        possibleSourceLanguages: ['es'],
      }),
    ).toBeNull()
  })

  it('does as the reader says', () => {
    expect(
      pickSourceLanguage({
        text: spanish,
        expectedSourceLanguage: 'pt',
        expectedTargetLanguage: 'en',
      }),
    ).toBe('pt')
  })
})

test('automatic translation stays on the device when that is the provider', () => {
  expect(
    resolveTranslationEngine({
      isAuto: true,
      provider: 'bergamot',
      isOnDeviceSupported: false,
      isBergamotSupported: true,
    }),
  ).toBe('bergamot')
})

test('a synced provider the device cannot run falls back to the default', () => {
  const settings = {provider: 'bergamot', isBergamotSupported: false}
  expect(
    resolveTranslationEngine({
      ...settings,
      isAuto: false,
      isOnDeviceSupported: true,
    }),
  ).toBe('on-device')
  expect(
    resolveTranslationEngine({
      ...settings,
      isAuto: false,
      isOnDeviceSupported: false,
    }),
  ).toBe('none')
})

describe('translateBySentence', () => {
  const run = (text: string, target: string) =>
    translateBySentence({
      text,
      target,
      split: line => line.match(/[^.]+\.?\s*/g) ?? [],
      translate: sentences =>
        Promise.resolve(sentences.map(sentence => `<${sentence}>`)),
    })

  it('keeps lines, blank ones included, and drops stray whitespace', async () => {
    await expect(run('One.  Two.\n\n  Three. \n', 'en')).resolves.toBe(
      '<One.> <Two.>\n\n<Three.>\n',
    )
  })

  it('puts no space between sentences in Japanese', async () => {
    await expect(run('One. Two.', 'ja')).resolves.toBe('<One.><Two.>')
  })
})
