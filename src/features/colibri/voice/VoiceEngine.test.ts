jest.mock('./media', () => ({
  voiceMedia: {},
  voiceMediaSupport: {screenShare: false},
}))
jest.mock('./rtc', () => ({createVoiceDevice: jest.fn()}))

import {VoiceEngine} from './VoiceEngine'

const DEFS = 'social.colibri.beta.voice.defs#'
const bob = 'did:plc:bob'

class FakeStream {
  constructor(public tracks: unknown[]) {}
}
;(globalThis as {MediaStream?: unknown}).MediaStream = FakeStream

/**
 * An engine past its handshake, with a server that answers every consume
 * request as soon as `answer` is called.
 */
function connected() {
  const engine = new VoiceEngine({did: 'did:plc:alice'} as never)
  const sent: {$type: string; producerId?: string}[] = []
  const tracks = new Map<string, {enabled: boolean}>()
  const internals = engine as unknown as {
    handleFrame: (frame: object) => void
    state: object
  }
  Object.assign(internals, {
    ready: true,
    device: {rtpCapabilities: {}},
    recvTransport: {
      id: 'recv',
      close: () => {},
      consume: ({producerId, kind}: {producerId: string; kind: string}) => {
        const track = {enabled: true}
        tracks.set(producerId, track)
        return Promise.resolve({
          id: `c-${producerId}`,
          producerId,
          kind,
          track,
          close: jest.fn(),
        })
      },
    },
    ws: {
      readyState: 1,
      send: (raw: string) => sent.push(JSON.parse(raw) as (typeof sent)[0]),
      close: () => {},
    },
  })
  internals.state = {...internals.state, status: 'joined', channel: 'channel'}
  const receive = (type: string, body: object) =>
    internals.handleFrame({$type: DEFS + type, ...body})
  const flush = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve()
  }
  const announce = (producerId: string, kind: string, source: string) =>
    receive('producerInfo', {producerId, did: bob, kind, source})
  const answer = async (producerId: string, kind: string) => {
    receive('consumerOptions', {id: `c-${producerId}`, producerId, kind})
    await flush()
  }
  return {engine, sent, tracks, receive, announce, answer}
}

it('keeps someone audible when their camera and screen come on', async () => {
  const call = connected()
  call.announce('mic', 'audio', 'microphone')
  await call.answer('mic', 'audio')
  call.announce('cam', 'video', 'camera')
  call.announce('screen', 'video', 'screen')
  call.announce('screen-sound', 'audio', 'screen')
  // Answers can come back in any order.
  await call.answer('screen-sound', 'audio')
  await call.answer('screen', 'video')
  await call.answer('cam', 'video')

  const {audio, participants} = call.engine.getSnapshot()
  expect(Object.keys(audio).sort()).toEqual(['mic', 'screen-sound'])
  expect(participants[bob]?.camera).toMatchObject({
    tracks: [call.tracks.get('cam')],
  })
  expect(participants[bob]?.screen).toMatchObject({
    tracks: [call.tracks.get('screen')],
  })

  call.receive('producerRemoved', {producerId: 'cam', did: bob})
  expect(call.engine.getSnapshot().participants[bob]?.camera).toBeUndefined()
  expect(Object.keys(call.engine.getSnapshot().audio)).toContain('mic')
  call.engine.leave()
})

it('deafens what is playing and what starts later', async () => {
  const call = connected()
  call.announce('mic', 'audio', 'microphone')
  await call.answer('mic', 'audio')
  call.engine.toggleDeafen()
  expect(call.tracks.get('mic')?.enabled).toBe(false)
  call.announce('screen-sound', 'audio', 'screen')
  await call.answer('screen-sound', 'audio')
  expect(call.tracks.get('screen-sound')?.enabled).toBe(false)
  call.engine.toggleDeafen()
  expect(call.tracks.get('mic')?.enabled).toBe(true)
  expect(call.tracks.get('screen-sound')?.enabled).toBe(true)
  call.engine.leave()
})

it('goes quiet when someone leaves', async () => {
  const call = connected()
  call.announce('mic', 'audio', 'microphone')
  await call.answer('mic', 'audio')
  call.receive('peerLeft', {did: bob})
  const {audio, participants} = call.engine.getSnapshot()
  expect(audio).toEqual({})
  expect(participants).toEqual({})
  call.engine.leave()
})
