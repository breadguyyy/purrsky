import {useSyncExternalStore} from 'react'

import {useColibriRuntime} from '../runtime/provider'
import {VoiceEngine, type VoiceEngineState} from '../voice/VoiceEngine'

const engines = new WeakMap<object, VoiceEngine>()
const noopSubscribe = () => () => {}
const emptyState: VoiceEngineState = {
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
  screenShareAvailable: false,
  screenShareReason: undefined,
}
const emptySnapshot = () => emptyState

function getEngine(runtime: object): VoiceEngine {
  let engine = engines.get(runtime)
  if (!engine) {
    engine = new VoiceEngine(runtime as never)
    engines.set(runtime, engine)
  }
  return engine
}

/** Hangs up for good, for when the account that made the call goes away. */
export function endColibriCall(runtime: object) {
  engines.get(runtime)?.close()
}

/**
 * Voice state and controls for the active runtime. The engine is a singleton
 * per runtime so a call survives navigating away from its channel.
 */
export function useColibriVoice() {
  const {runtime} = useColibriRuntime()
  const engine = runtime ? getEngine(runtime) : undefined
  const state = useSyncExternalStore(
    engine?.subscribe ?? noopSubscribe,
    engine?.getSnapshot ?? emptySnapshot,
  )

  const withEngine = async <T,>(
    run: (instance: VoiceEngine) => Promise<T> | T,
  ) => {
    if (!engine) return undefined
    return run(engine)
  }

  return {
    state,
    did: runtime?.did,
    join: (community: string, channel: string) =>
      withEngine(instance => instance.join(community, channel)),
    leave: () => withEngine(instance => instance.leave()),
    toggleMute: () => withEngine(instance => instance.toggleMute()),
    toggleDeafen: () => withEngine(instance => instance.toggleDeafen()),
    toggleCamera: () => withEngine(instance => instance.toggleCamera()),
    shareScreen: () => withEngine(instance => instance.shareScreen()),
    stopScreenShare: () => withEngine(instance => instance.stopScreenShare()),
    moderate: (
      did: string,
      patch: {
        muted?: boolean
        deafened?: boolean
        disconnect?: boolean
        moveTo?: string
      },
    ) => withEngine(instance => instance.moderate(did, patch)),
  }
}
