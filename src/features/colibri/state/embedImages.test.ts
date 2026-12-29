import {embedImageSources} from './embedImages'

const proxied = (url: string) =>
  `https://api.colibri.social/xrpc/social.colibri.beta.embed.getImage?url=${encodeURIComponent(url)}&exp=1&sig=s`

it('loads known hosts directly, with the proxy to fall back on', () => {
  const image = 'https://colibri.social/og/emoji/did:plc:a/3abc.png'
  expect(embedImageSources(proxied(image))).toEqual([image, proxied(image)])
})

it('never contacts an unknown site directly', () => {
  for (const image of [
    'https://example.com/a.png',
    'https://colibri.social.example.com/a.png',
    'http://colibri.social/a.png',
    'not a url',
  ]) {
    expect(embedImageSources(proxied(image))).toEqual([proxied(image)])
  }
})
