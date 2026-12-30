# expo-bergamot-translator

Mozilla's Bergamot translator, the engine in Firefox, for iOS and Android. It
runs Marian models on the CPU. Web runs the same version as WebAssembly, see
`src/lib/translation/README.md`.

```ts
import BergamotTranslator from '@bsky.app/expo-bergamot-translator'

if (BergamotTranslator?.isAvailable) {
  const sentences = BergamotTranslator.splitSentences(text, 'es')
  const translated = await BergamotTranslator.translateAsync(
    [{model, lex, sourceVocab, targetVocab}],
    sentences,
  )
}
```

The module knows nothing about where models come from.
`src/lib/translation/bergamot/client.ts` downloads them.

## Layout

- `cpp/`: `engine.h` is all the platforms see. `CMakeLists.txt` builds it over
  Mozilla's sources, which `sources.cmake` downloads into `build/sources` and
  edits. Every edit there says why, and fails the build if it stops applying.
- `android/`: JNI and Kotlin. Gradle runs CMake.
- `ios/`: Objective-C++ and Swift. `build-engine.sh` runs CMake as a build phase
  of the pod, which needs `brew install cmake`.

The first build downloads the sources and compiles for a few minutes per
architecture. The engine is always built optimized, in debug apps too.

## Things to know

- **64-bit only.** Marian's ARM code needs AArch64. On Android it also needs API
  28. Elsewhere `isAvailable` is false.
- **Sentences come in split.** Upstream uses ssplit-cpp and PCRE2 for that, and
  Firefox `Intl.Segmenter`. We use ICU on Android and `CFStringTokenizer` on iOS.
- **Memory.** About 150 MB per loaded model, of which there are two at most.
  `unloadAsync` frees them.
- **Output differs a little between platforms.** Each CPU has its own code for the
  8-bit matrix products, which round differently, and that tips close calls the
  other way. It is not better or worse on any of them: on 200 sentences of
  FLORES, chrF is within 0.2 of the web build's.
- **Do not pass unchecked files.** Marian trusts a model file's own offsets, so a
  truncated one can crash the app. Compare `sha256Async` first.

## Updating

The commits are in `cpp/sources.cmake`. Use the revision that the
`translations-wasm-v2` record in Remote Settings names, and update the web engine
along with it (`scripts/build-translation-worker.mjs`). The other commits are the
submodules of that revision.
