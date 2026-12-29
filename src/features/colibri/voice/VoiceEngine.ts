import {
  appViewServiceRef,
  AUTH_SUBPROTOCOL,
  closeProducerFrame,
  colibri,
  connectTransportFrame,
  consumeFrame,
  createTransportFrame,
  decodeVoiceFrame,
  encodeVoiceFrame,
  getRtpCapabilitiesFrame,
  joinFrame,
  leaveFrame,
  produceFrame,
  resumeConsumerFrame,
  setSelfStateFrame,
  VOICE_SIGNAL_LXM,
  VOICE_SIGNAL_PATH,
  voiceFramePermissions,
  voiceHeartbeatFrame,
} from '@colibri-social/lib'
import {appViewOrigin} from '@colibri-social/sdk'
import {type Device, type types as MediasoupTypes} from 'mediasoup-client'

import {type ColibriRuntime} from '../runtime/createColibriRuntime'
import {
  type ColibriScreenQuality,
  deviceSettingsStore,
} from '../state/deviceSettings'
import {asColibriDid, asColibriSpaceRef} from '../state/ids'
import {colibriLocalStore} from '../state/localStore'
import {
  type DeviceProblem,
  deviceProblemOf,
  type VoiceDevice,
} from './deviceProblem'
import {voiceMedia, voiceMediaSupport} from './media'
import {createVoiceDevice} from './rtc'

const DEFS = 'social.colibri.beta.voice.defs#'
const T = {
  rtpCapabilities: `${DEFS}rtpCapabilities`,
  transportOptions: `${DEFS}transportOptions`,
  ack: `${DEFS}ack`,
  producerInfo: `${DEFS}producerInfo`,
  consumerOptions: `${DEFS}consumerOptions`,
  error: `${DEFS}error`,
  joined: `${DEFS}joined`,
  peerJoined: `${DEFS}peerJoined`,
  peerLeft: `${DEFS}peerLeft`,
  producerRemoved: `${DEFS}producerRemoved`,
  speakingUpdate: `${DEFS}speakingUpdate`,
  moderationChanged: `${DEFS}moderationChanged`,
  disconnected: `${DEFS}disconnected`,
  moved: `${DEFS}moved`,
  callElsewhere: `${DEFS}callElsewhere`,
  permissionsChanged: `${DEFS}permissionsChanged`,
} as const

export type VoiceParticipant = {
  did: string
  camera?: MediaStream
  screen?: MediaStream
  speaking?: boolean
}

type RemoteProducer = {
  producerId: string
  did: string
  kind: 'audio' | 'video'
  source: string
}

export type VoiceEngineState = {
  status: 'idle' | 'connecting' | 'joined' | 'error'
  community: string | undefined
  channel: string | undefined
  permissions: string[]
  muted: boolean
  deafened: boolean
  camera: boolean
  screen: boolean
  localStream: MediaStream | undefined
  participants: Record<string, VoiceParticipant>
  /**
   * Everything there is to hear, by producer. Someone can have both a
   * microphone and the sound of a shared screen.
   */
  audio: Record<string, MediaStream>
  error: string | undefined
  /** Why the microphone or camera is off, while the call itself is fine. */
  deviceProblem: DeviceProblem | undefined
  screenShareAvailable: boolean
  screenShareReason: string | undefined
}

type Waiter = {
  types: Set<string>
  matches?: (frame: Record<string, unknown>) => boolean
  resolve: (frame: Record<string, unknown> & {$type: string}) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
}

const initialState: VoiceEngineState = {
  status: 'idle',
  community: undefined,
  channel: undefined,
  permissions: [],
  muted: false,
  deafened: false,
  camera: false,
  screen: false,
  localStream: undefined,
  participants: {},
  audio: {},
  error: undefined,
  deviceProblem: undefined,
  screenShareAvailable: voiceMediaSupport.screenShare,
  screenShareReason: voiceMediaSupport.screenShareReason,
}

export class VoiceEngine {
  private runtime: ColibriRuntime
  private state = initialState
  private listeners = new Set<() => void>()
  private ws: WebSocket | undefined
  private device: Device | undefined
  private sendTransport: MediasoupTypes.Transport | undefined
  private recvTransport: MediasoupTypes.Transport | undefined
  private waiters: Waiter[] = []
  private micProducer: MediasoupTypes.Producer | undefined
  private cameraProducer: MediasoupTypes.Producer | undefined
  private screenProducer: MediasoupTypes.Producer | undefined
  private micTrack: MediaStreamTrack | undefined
  private cameraTrack: MediaStreamTrack | undefined
  private screenTrack: MediaStreamTrack | undefined
  private consumers = new Map<string, MediasoupTypes.Consumer>()
  /** What others are sending, from when it is announced until it is removed. */
  private producers = new Map<string, RemoteProducer>()
  private pendingProducers: RemoteProducer[] = []
  private heartbeat: ReturnType<typeof setInterval> | undefined
  private ready = false
  private startingMicrophone = false

  constructor(runtime: ColibriRuntime) {
    this.runtime = runtime
  }

  getSnapshot = () => this.state

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private set(patch: Partial<VoiceEngineState>) {
    this.state = {...this.state, ...patch}
    for (const listener of this.listeners) listener()
  }

  private updateParticipant(did: string, patch: Partial<VoiceParticipant>) {
    const current = this.state.participants[did] ?? {did}
    this.set({
      participants: {
        ...this.state.participants,
        [did]: {...current, ...patch},
      },
    })
  }

  private removeParticipant(did: string) {
    if (!(did in this.state.participants)) return
    const next = {...this.state.participants}
    delete next[did]
    this.set({participants: next})
  }

  private send(frame: unknown) {
    if (this.ws?.readyState !== 1) return false
    this.ws.send(encodeVoiceFrame(frame as never))
    return true
  }

  private request(
    frame: unknown,
    expected: readonly string[],
    matches?: Waiter['matches'],
  ): Promise<Record<string, unknown> & {$type: string}> {
    const {promise, resolve, reject} = Promise.withResolvers<
      Record<string, unknown> & {$type: string}
    >()
    const waiter: Waiter = {
      types: new Set(expected),
      matches,
      resolve,
      reject,
      timer: setTimeout(() => {
        this.waiters = this.waiters.filter(entry => entry !== waiter)
        reject(new Error('Voice server did not answer in time'))
      }, 15_000),
    }
    this.waiters.push(waiter)
    if (!this.send(frame)) {
      clearTimeout(waiter.timer)
      this.waiters = this.waiters.filter(entry => entry !== waiter)
      reject(new Error('Voice connection is not open'))
    }
    return promise
  }

  private rejectWaiters(error: Error) {
    for (const waiter of this.waiters) {
      clearTimeout(waiter.timer)
      waiter.reject(error)
    }
    this.waiters = []
  }

  private handleFrame(frame: Record<string, unknown> & {$type: string}) {
    if (frame.$type === T.error) {
      const error = new Error(
        typeof frame.message === 'string' ? frame.message : 'Voice error',
      )
      this.rejectWaiters(error)
      return
    }
    const index = this.waiters.findIndex(
      waiter =>
        waiter.types.has(frame.$type) && (waiter.matches?.(frame) ?? true),
    )
    if (index >= 0) {
      const [waiter] = this.waiters.splice(index, 1)
      clearTimeout(waiter.timer)
      waiter.resolve(frame)
      return
    }
    switch (frame.$type) {
      case T.producerInfo: {
        const did = String(frame.did)
        if (did === this.runtime.did) return
        const producerId = String(frame.producerId)
        if (this.producers.has(producerId)) return
        const producer: RemoteProducer = {
          producerId,
          did,
          kind: frame.kind === 'video' ? 'video' : 'audio',
          source: typeof frame.source === 'string' ? frame.source : '',
        }
        this.producers.set(producerId, producer)
        void this.consumeProducer(producer)
        return
      }
      case T.peerJoined:
        this.updateParticipant(String(frame.did), {})
        return
      case T.peerLeft: {
        const did = String(frame.did)
        for (const producer of [...this.producers.values()]) {
          if (producer.did === did) this.dropProducer(producer.producerId)
        }
        this.removeParticipant(did)
        return
      }
      case T.producerRemoved:
        this.dropProducer(String(frame.producerId))
        return
      case T.speakingUpdate: {
        const did = String(frame.did)
        const speaking = Boolean(frame.speaking)
        colibriLocalStore.setVoiceActivity(did, speaking)
        this.updateParticipant(did, {speaking})
        return
      }
      case T.moderationChanged: {
        const did = String(frame.did)
        if (did === this.runtime.did) {
          this.set({
            muted: Boolean(frame.muted),
            deafened: Boolean(frame.deafened),
          })
          this.applyMutes()
        }
        return
      }
      case T.permissionsChanged:
        this.set({
          permissions: voiceFramePermissions(frame as never) ?? [],
        })
        return
      case T.disconnected:
        void this.leave()
        return
      case T.moved: {
        const channel = String(frame.channel)
        const community = this.state.community
        void this.join(community ?? '', channel)
        return
      }
      default:
        return
    }
  }

  /** Connects to the given node, or to whichever one is the default. */
  private async openSocket(community: string, node?: string) {
    const app = this.runtime.client.live.managingApp(community)
    const endpoint =
      node ??
      this.runtime.client.transport.nodesFor(app)?.endpointFor('voice') ??
      appViewOrigin(app) ??
      this.runtime.client.transport.appView
    const token = await this.runtime.serviceAuth({
      aud: appViewServiceRef(app),
      lxm: VOICE_SIGNAL_LXM,
    })
    const url = `${endpoint.replace(/^http/, 'ws').replace(/\/$/, '')}${VOICE_SIGNAL_PATH}`
    const socket = new WebSocket(url, [AUTH_SUBPROTOCOL, token])
    this.ws = socket
    const {promise, resolve, reject} = Promise.withResolvers<void>()
    socket.onopen = () => resolve()
    socket.onerror = () => reject(new Error('Could not connect to voice'))
    socket.onmessage = event => {
      const raw =
        typeof event.data === 'string' ? event.data : String(event.data)
      const frame = decodeVoiceFrame(raw)
      if (frame) this.handleFrame(frame)
    }
    socket.onclose = () => {
      if (this.ws === socket) {
        this.rejectWaiters(new Error('Voice connection closed'))
        if (this.state.status === 'joined') {
          // Also turns off the microphone, which would otherwise stay on.
          this.leave()
          this.set({error: 'Voice connection closed'})
        }
      }
    }
    await promise
    this.ready = true
  }

  async join(community: string, channel: string) {
    if (!community || !channel) return
    this.leave()
    this.ready = false
    this.set({
      ...initialState,
      status: 'connecting',
      community,
      channel,
      screenShareAvailable: voiceMediaSupport.screenShare,
      screenShareReason: voiceMediaSupport.screenShareReason,
    })
    try {
      const requestJoin = () =>
        this.request(joinFrame(asColibriSpaceRef(channel)), [
          T.joined,
          T.callElsewhere,
          T.error,
        ])
      await this.openSocket(community)
      let joined = await requestJoin()
      if (joined.$type === T.callElsewhere) {
        // A call lives on one node, and we can land on any of them.
        const previous = this.ws
        this.ws = undefined
        previous?.close()
        await this.openSocket(community, String(joined.signalingUrl))
        joined = await requestJoin()
        if (joined.$type === T.callElsewhere) {
          throw new Error('Could not find the server hosting this call')
        }
      }
      const permissions = voiceFramePermissions(joined as never) ?? []
      this.set({status: 'joined', permissions})
      await this.setupMedia()
      const settings = deviceSettingsStore.getSnapshot()
      await this.startMicrophone(settings.muteOnJoin)
      if (settings.deafenOnJoin && !this.state.deafened) this.toggleDeafen()
      this.heartbeat = setInterval(() => {
        this.send(voiceHeartbeatFrame())
      }, 20_000)
      this.updateLocalVoiceState()
      if (!settings.cameraOff) void this.toggleCamera()
    } catch (error) {
      this.set({
        status: 'error',
        error: error instanceof Error ? error.message : String(error),
      })
      this.leave()
      this.set({
        status: 'error',
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  private async setupMedia() {
    const caps = await this.request(getRtpCapabilitiesFrame(), [
      T.rtpCapabilities,
      T.error,
    ])
    const device = createVoiceDevice()
    await device.load({
      routerRtpCapabilities: caps.payload as MediasoupTypes.RtpCapabilities,
    })
    this.device = device

    const sendOptions = await this.request(createTransportFrame('send'), [
      T.transportOptions,
      T.error,
    ])
    const sendTransport = device.createSendTransport(
      transportOptionsOf(sendOptions),
    )
    this.sendTransport = sendTransport
    sendTransport.on('connect', ({dtlsParameters}, callback, errback) => {
      void this.request(
        connectTransportFrame(sendTransport.id, dtlsParameters),
        [T.ack, T.error],
      )
        .then(() => callback())
        .catch(error => errback(error as Error))
    })
    sendTransport.on(
      'produce',
      ({kind, rtpParameters, appData}, callback, errback) => {
        const source =
          appData && typeof appData.source === 'string'
            ? (appData.source as 'mic' | 'cam' | 'screen')
            : 'mic'
        void this.request(
          produceFrame(sendTransport.id, kind, rtpParameters, source),
          [T.producerInfo, T.error],
          // Someone else can start sending while we wait for our own answer.
          frame => frame.did === this.runtime.did,
        )
          .then(frame => callback({id: String(frame.producerId)}))
          .catch(error => errback(error as Error))
      },
    )

    const recvOptions = await this.request(createTransportFrame('recv'), [
      T.transportOptions,
      T.error,
    ])
    const recvTransport = device.createRecvTransport(
      transportOptionsOf(recvOptions),
    )
    this.recvTransport = recvTransport
    recvTransport.on('connect', ({dtlsParameters}, callback, errback) => {
      void this.request(
        connectTransportFrame(recvTransport.id, dtlsParameters),
        [T.ack, T.error],
      )
        .then(() => callback())
        .catch(error => errback(error as Error))
    })
    this.ready = true
    const pending = this.pendingProducers.splice(0)
    for (const producer of pending) void this.consumeProducer(producer)
  }

  private async consumeProducer(producer: RemoteProducer) {
    const transport = this.recvTransport
    if (!this.ready || !transport || !this.device) {
      this.pendingProducers.push(producer)
      return
    }
    const {producerId, did, kind, source} = producer
    try {
      const options = await this.request(
        consumeFrame(transport.id, producerId, this.device.rtpCapabilities),
        [T.consumerOptions, T.error],
        frame => frame.producerId === producerId,
      )
      const consumer = await transport.consume({
        id: String(options.id),
        producerId,
        kind: options.kind as MediasoupTypes.MediaKind,
        rtpParameters: options.rtpParameters as MediasoupTypes.RtpParameters,
      })
      // It can be gone by now, or the call can.
      if (this.producers.get(producerId) !== producer) {
        consumer.close()
        return
      }
      this.consumers.set(producerId, consumer)
      this.send(resumeConsumerFrame(consumer.id))
      const stream = new MediaStream([consumer.track])
      if (kind === 'audio') {
        consumer.track.enabled = !this.state.deafened
        this.set({audio: {...this.state.audio, [producerId]: stream}})
      } else {
        this.updateParticipant(
          did,
          source === 'screen' ? {screen: stream} : {camera: stream},
        )
      }
    } catch {
      // Not fatal to the call. Forgetting it lets a new announcement retry.
      if (this.producers.get(producerId) === producer) {
        this.producers.delete(producerId)
      }
    }
  }

  private dropProducer(producerId: string) {
    const producer = this.producers.get(producerId)
    if (!producer) return
    this.producers.delete(producerId)
    this.pendingProducers = this.pendingProducers.filter(
      entry => entry !== producer,
    )
    this.consumers.get(producerId)?.close()
    this.consumers.delete(producerId)
    if (producer.kind === 'audio') {
      const audio = {...this.state.audio}
      delete audio[producerId]
      this.set({audio})
    } else if (producer.did in this.state.participants) {
      this.updateParticipant(
        producer.did,
        producer.source === 'screen'
          ? {screen: undefined}
          : {camera: undefined},
      )
    }
  }

  /** Silences the tracks themselves, which works the same on every platform. */
  private applyMutes() {
    if (this.micTrack) this.micTrack.enabled = !this.state.muted
    for (const consumer of this.consumers.values()) {
      if (consumer.kind === 'audio') {
        consumer.track.enabled = !this.state.deafened
      }
    }
  }

  /** The server keeps showing a stopped camera unless it is told. */
  private closeProducer(producer: MediasoupTypes.Producer | undefined) {
    if (!producer) return
    producer.close()
    this.send(closeProducerFrame(producer.id))
  }

  /** Without a microphone the call goes on, muted. Unmuting tries again. */
  private async startMicrophone(muted: boolean) {
    const transport = this.sendTransport
    if (!transport || this.startingMicrophone) return
    if (!this.state.permissions.includes('voice.speak')) {
      this.set({muted: true})
      return
    }
    this.startingMicrophone = true
    try {
      const stream = await voiceMedia.getUserMedia({
        audio: deviceConstraint(
          deviceSettingsStore.getSnapshot().inputDeviceId,
        ),
      })
      const track = stream.getAudioTracks()[0]
      if (!track) return
      // The permission prompt can outlast the call.
      if (this.sendTransport !== transport) {
        track.stop()
        return
      }
      this.micTrack = track
      track.enabled = !muted
      this.micProducer = await transport.produce({
        track,
        appData: {source: 'mic'},
      })
      this.updateLocalStream()
      this.set({muted, deviceProblem: undefined})
      this.send(setSelfStateFrame({muted}))
    } catch (error) {
      if (this.sendTransport !== transport) return
      this.micTrack?.stop()
      this.micTrack = undefined
      this.set({muted: true})
      this.send(setSelfStateFrame({muted: true}))
      this.reportDeviceError(error, 'microphone')
    } finally {
      this.startingMicrophone = false
    }
    this.updateLocalVoiceState()
  }

  private reportDeviceError(error: unknown, device: VoiceDevice) {
    const deviceProblem = deviceProblemOf(error, device)
    this.set(
      deviceProblem
        ? {deviceProblem}
        : {error: error instanceof Error ? error.message : String(error)},
    )
  }

  private updateLocalStream() {
    const tracks = [this.micTrack, this.cameraTrack].filter(
      (track): track is MediaStreamTrack => !!track,
    )
    this.set({
      localStream: tracks.length ? new MediaStream(tracks) : undefined,
    })
  }

  private updateLocalVoiceState() {
    if (!this.state.channel) return
    colibriLocalStore.setVoiceState(this.runtime.did, {
      channel: this.state.channel as never,
      muted: this.state.muted,
      deafened: this.state.deafened,
      camera: this.state.camera,
      screen: this.state.screen,
    })
  }

  /** Resolves to the reason when there is no microphone to unmute. */
  async toggleMute(): Promise<DeviceProblem | undefined> {
    if (!this.state.channel) return
    const muted = !this.state.muted
    if (!muted && !this.micTrack) {
      await this.startMicrophone(false)
      return this.state.deviceProblem
    }
    this.set({muted})
    this.applyMutes()
    this.send(setSelfStateFrame({muted}))
    this.updateLocalVoiceState()
  }

  toggleDeafen() {
    if (!this.state.channel) return
    const deafened = !this.state.deafened
    this.set({deafened})
    this.applyMutes()
    this.send(setSelfStateFrame({deafened}))
    this.updateLocalVoiceState()
  }

  async toggleCamera() {
    if (!this.sendTransport) return
    if (this.state.camera) {
      this.closeProducer(this.cameraProducer)
      this.cameraProducer = undefined
      this.cameraTrack?.stop()
      this.cameraTrack = undefined
      this.updateLocalStream()
      this.set({camera: false})
      this.updateLocalVoiceState()
      return
    }
    if (!this.state.permissions.includes('voice.camera')) return
    try {
      const stream = await voiceMedia.getUserMedia({
        video: deviceConstraint(
          deviceSettingsStore.getSnapshot().cameraDeviceId,
        ),
      })
      const track = stream.getVideoTracks()[0]
      if (!track) return
      this.cameraTrack = track
      this.cameraProducer = await this.sendTransport.produce({
        track,
        appData: {source: 'cam'},
      })
      this.updateLocalStream()
      this.set({camera: true, deviceProblem: undefined})
      this.updateLocalVoiceState()
    } catch (error) {
      this.reportDeviceError(error, 'camera')
    }
  }

  async shareScreen() {
    if (!this.sendTransport) return
    if (!this.state.permissions.includes('voice.screenshare')) return
    if (!voiceMediaSupport.screenShare) {
      this.set({
        error:
          voiceMediaSupport.screenShareReason ??
          'Screen sharing unavailable in this build',
      })
      return
    }
    try {
      const stream = await voiceMedia.getDisplayMedia({
        video: SCREEN_QUALITY[deviceSettingsStore.getSnapshot().screenQuality],
      })
      const track = stream.getVideoTracks()[0]
      if (!track) return
      this.screenTrack = track
      track.addEventListener('ended', () => {
        void this.stopScreenShare()
      })
      this.screenProducer = await this.sendTransport.produce({
        track,
        appData: {source: 'screen'},
      })
      this.set({screen: true})
      this.updateLocalVoiceState()
    } catch (error) {
      this.set({
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  stopScreenShare() {
    this.closeProducer(this.screenProducer)
    this.screenProducer = undefined
    this.screenTrack?.stop()
    this.screenTrack = undefined
    this.set({screen: false})
    this.updateLocalVoiceState()
  }

  async moderate(
    did: string,
    patch: {
      muted?: boolean
      deafened?: boolean
      disconnect?: boolean
      moveTo?: string
    },
  ) {
    if (!this.state.channel) return
    await this.runtime.client.transport.procedure(colibri.voice.moderate.main, {
      body: {
        channel: asColibriSpaceRef(this.state.channel),
        subject: asColibriDid(did),
        ...patch,
        ...(patch.moveTo ? {moveTo: asColibriSpaceRef(patch.moveTo)} : {}),
      },
    })
  }

  leave() {
    if (this.heartbeat) clearInterval(this.heartbeat)
    this.heartbeat = undefined
    if (this.ws?.readyState === 1) {
      try {
        this.send(leaveFrame())
      } catch {
        // Ignore a socket that is closing.
      }
    }
    this.ready = false
    this.rejectWaiters(new Error('Left the voice channel'))
    this.ws?.close()
    this.ws = undefined
    this.micProducer?.close()
    this.cameraProducer?.close()
    this.screenProducer?.close()
    this.micProducer = undefined
    this.cameraProducer = undefined
    this.screenProducer = undefined
    this.micTrack?.stop()
    this.cameraTrack?.stop()
    this.screenTrack?.stop()
    this.micTrack = undefined
    this.cameraTrack = undefined
    this.screenTrack = undefined
    for (const consumer of this.consumers.values()) consumer.close()
    this.consumers.clear()
    this.producers.clear()
    this.pendingProducers = []
    this.sendTransport?.close()
    this.recvTransport?.close()
    this.sendTransport = undefined
    this.recvTransport = undefined
    this.device = undefined
    if (this.state.channel) {
      colibriLocalStore.setVoiceState(this.runtime.did, undefined)
    }
    this.set({
      ...initialState,
      screenShareAvailable: voiceMediaSupport.screenShare,
      screenShareReason: voiceMediaSupport.screenShareReason,
    })
  }

  close() {
    void this.leave()
  }
}

/** Screen capture only accepts upper bounds, never exact sizes. */
const SCREEN_QUALITY: Record<ColibriScreenQuality, MediaTrackConstraints> = {
  low: {height: {max: 720}, frameRate: {max: 15}},
  medium: {height: {max: 1080}, frameRate: {max: 30}},
  high: {height: {max: 2160}, frameRate: {max: 60}},
}

/**
 * `ideal` rather than `exact`, so an unplugged device falls back to the system
 * default instead of failing the call.
 */
function deviceConstraint(deviceId: string | undefined) {
  return deviceId ? {deviceId: {ideal: deviceId}} : true
}

function transportOptionsOf(
  frame: Record<string, unknown> & {$type: string},
): MediasoupTypes.TransportOptions {
  return {
    id: String(frame.id),
    iceParameters: frame.iceParameters as MediasoupTypes.IceParameters,
    iceCandidates: frame.iceCandidates as MediasoupTypes.IceCandidate[],
    dtlsParameters: frame.dtlsParameters as MediasoupTypes.DtlsParameters,
    iceServers:
      frame.iceServers as MediasoupTypes.TransportOptions['iceServers'],
  }
}
