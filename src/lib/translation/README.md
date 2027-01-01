# Translation

A hook for translating text on-device for inline display.

## Engines

`engine.ts` picks one per call from the translation provider in Languages
settings:

* `bergamot`: Mozilla's Firefox Translations models, on every platform. The
  default where the device can run it. Each language is a download of 20 to 45 MB.
* `on-device`: Apple Translation (iOS 18+) or ML Kit (Android). Used for manual
  translations on native with any other provider except MyMemory.
* `mymemory`: a web API, also used for automatic translation with any provider
  except Mozilla.
* `none`: opens an external translator.

### Bergamot

The same engine runs in two forms: as WebAssembly in a web worker on web
(`bergamot/translator.worker.ts`), and compiled into the native apps
(`modules/expo-bergamot-translator`). `bergamot/client.ts` and `client.web.ts`
start it on demand and free its memory after a minute without requests. 32-bit
devices and Android 8 and older do not have it, and are not offered it.

A pair without a model of its own goes by way of English. The models come from a
mirror on Hugging Face, because Mozilla's CDN only answers Firefox itself;
`models.json` pins its revision and the hash of every file, which the build
script checks against Mozilla's. They are kept in Cache Storage on web and in the
cache directory on native.

After changing the worker, run `pnpm translation:build`.

## Translating text

```tsx
const langPrefs = useLanguagePrefs()
const {translate} = useTranslate({key: post.uri})

// ...

void translate({
  text: record.text,
  targetLangCode: langPrefs.primaryLanguage,
})
```

## Clearing/hiding a translation

```tsx
const {clearTranslation} = useTranslate({key: post.uri})

// ...

clearTranslation()
```

## Rendering a translation

```tsx
const {translationState} = useTranslate({key: post.uri})

// ...

switch (translationState.status) {
  case 'idle':
    // Default state; render a link that calls `translate`.
    break;
  case 'loading':
    // On-device translation is in progress; render a loading spinner.
    break;
  case 'success':
    // Translation complete; render `translationState.translatedText` and a link
    // that calls `clearTranslation`.
    break;
  case 'error':
    // On-device translation failed; render `translationState.message` and a
    // link to `translate` from `useGoogleTranslate` as a fallback.
    break;
}
```

## Notes

* Android only supports two-letter language codes.
   * For example, this means it doesn’t differentiate between `pt-BR` and `pt-PT`.
* Android and iOS only support a subset of the language options we offer (iOS supports fewer than Android).
* Individual language packs must be downloaded on iOS.
