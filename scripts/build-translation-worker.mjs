#!/usr/bin/env node
/**
 * Builds the on-device translation worker into
 * `public/static/translation/v1/worker.js`, and fetches what it depends on when
 * that is not there yet: Mozilla's Bergamot engine next to it, and
 * `src/lib/translation/bergamot/models.json`, the list of models. All of it is
 * committed, so this only needs to run when one of them changes.
 *
 * Like build-local-alt-text.mjs, this uses the esbuild that comes with the Expo
 * toolchain.
 *
 * Usage: node scripts/build-translation-worker.mjs
 */

import {createHash} from 'node:crypto'
import {existsSync, mkdirSync, statSync, writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {basename, dirname, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {gunzipSync, zstdDecompressSync} from 'node:zlib'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ENTRY = join(ROOT, 'src/lib/translation/bergamot/translator.worker.ts')
const OUTPUT_DIR = join(ROOT, 'public/static/translation/v1')

const MANIFEST = join(ROOT, 'src/lib/translation/bergamot/models.json')

/*
 * The glue and the wasm are two halves of one build (v0.6.0) and have to be
 * updated together. The wasm comes from the `translations-wasm-v2` Remote
 * Settings collection.
 */
const ENGINE_FILES = [
  {
    name: 'bergamot-translator.js',
    url: 'https://raw.githubusercontent.com/mozilla-firefox/firefox/48d55cf7ec80093903e2ef7f58b61a84a22ef716/toolkit/components/translations/bergamot-translator/bergamot-translator.js',
    sha256: 'faff1ef6285b0d26f01787776fd49299dfb756ecb9688aa990c250e66797b47d',
  },
  {
    name: 'bergamot-translator.wasm',
    url: 'https://firefox-settings-attachments.cdn.mozilla.net/main-workspace/translations-wasm-v2/a76f9efe-b185-4a7f-9c3b-5f5d216d12e6.zst',
    decompress: zstdDecompressSync,
    sha256: 'f38ef807636a7c994afedaab7ff8ffe0d590d21897f05139f747b80fd7bbe926',
  },
]

/*
 * Browsers cannot read the models from Mozilla: the Firefox CDN answers 406 to
 * anything but Firefox, and the public bucket has no CORS headers for us. This
 * is a mirror by a third party, so every file is checked against Mozilla's.
 */
const MODEL_REPOSITORY = 'midudev/firefox-translations'
const MODEL_REVISION = '6f6acd72c26975a06a8e61b72d1fbacbd184c23f'
const REMOTE_SETTINGS =
  'https://firefox.settings.services.mozilla.com/v1/buckets/main/collections'
const MODEL_REGISTRY =
  'https://storage.googleapis.com/moz-fx-translations-data--303e-prod-translations-data'

/** Directory names in the mirror that are not the language codes we use. */
const MIRROR_LANGUAGES = {
  zh: ['zh-Hans'],
  hbs: ['bs', 'hr', 'sr'],
  // A copy of `nb`.
  no: [],
}

mkdirSync(OUTPUT_DIR, {recursive: true})

async function download(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: ${res.status}`)
  return Buffer.from(await res.arrayBuffer())
}

const downloadJson = async url => JSON.parse(await download(url))
const hash = bytes => createHash('sha256').update(bytes).digest('hex')

for (const {name, url, decompress, sha256} of ENGINE_FILES) {
  const output = join(OUTPUT_DIR, name)
  if (existsSync(output)) continue
  const body = await download(url)
  const bytes = decompress ? decompress(body) : body
  if (hash(bytes) !== sha256) throw new Error(`${name}: hash mismatch`)
  writeFileSync(output, bytes)
  console.log(`${name}: downloaded ${(bytes.length / 1024).toFixed(0)} KB`)
}

if (!existsSync(MANIFEST)) {
  const [mirror, registry, v1, v2] = await Promise.all([
    downloadJson(
      `https://huggingface.co/api/models/${MODEL_REPOSITORY}/revision/${MODEL_REVISION}?blobs=true`,
    ),
    downloadJson(`${MODEL_REGISTRY}/db/models.json`),
    downloadJson(`${REMOTE_SETTINGS}/translations-models/records`),
    downloadJson(`${REMOTE_SETTINGS}/translations-models-v2/records`),
  ])
  const mozillaHashes = new Set([
    ...v1.data.map(record => record.attachment.hash),
    ...v2.data.map(record => record.decompressedHash),
  ])

  /** For a file that Mozilla has published without a hash. */
  async function isInRegistry(path, sha256) {
    const [directory, name] = path.split('/')
    for (const {files} of registry.models[directory] ?? []) {
      for (const file of Object.values(files)) {
        if (basename(file.path) !== `${name}.gz`) continue
        const bytes = await download(`${MODEL_REGISTRY}/${file.path}`)
        if (hash(gunzipSync(bytes)) === sha256) return true
      }
    }
    return false
  }

  const models = {}
  for (const {rfilename: path, size, lfs} of mirror.siblings) {
    const match =
      /^(\w+(?:-Hant)?)-(\w+(?:-Hant)?)\/(model|lex|vocab|srcvocab|trgvocab)\./.exec(
        path,
      )
    if (!match) continue
    const [, source, target, type] = match
    const {sha256} = lfs
    if (!mozillaHashes.has(sha256) && !(await isInRegistry(path, sha256))) {
      throw new Error(`${path} is not a file that Mozilla published`)
    }
    for (const from of MIRROR_LANGUAGES[source] ?? [source]) {
      for (const to of MIRROR_LANGUAGES[target] ?? [target]) {
        const files = (models[`${from}>${to}`] ??= [])
        files.push({type, path, size, sha256})
      }
    }
  }
  for (const [pair, files] of Object.entries(models)) {
    const types = files.map(({type}) => type).join()
    if (
      types !== 'lex,model,vocab' &&
      types !== 'lex,model,srcvocab,trgvocab'
    ) {
      throw new Error(`${pair} has unexpected files: ${types}`)
    }
  }
  writeFileSync(
    MANIFEST,
    JSON.stringify(
      {repository: MODEL_REPOSITORY, revision: MODEL_REVISION, models},
      null,
      2,
    ) + '\n',
  )
  console.log(`models.json: ${Object.keys(models).length} language pairs`)
}

const esbuild = createRequire(import.meta.url)('esbuild')
const outfile = join(OUTPUT_DIR, 'worker.js')
await esbuild.build({
  entryPoints: [ENTRY],
  outfile,
  bundle: true,
  // A classic worker: the engine glue is loaded with importScripts.
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  minify: true,
  legalComments: 'none',
  logLevel: 'warning',
})

console.log(`worker.js: ${(statSync(outfile).size / 1024).toFixed(0)} KB`)
