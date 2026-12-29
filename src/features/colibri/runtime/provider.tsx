import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import {AppState, View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'
import {useQueryClient} from '@tanstack/react-query'

import {logger} from '#/logger'
import {listenNetworkConfirmed} from '#/state/events'
import {useOAuthSession,useSession} from '#/state/session'
import {restoreOAuthSession} from '#/state/session/oauth-client-adapter'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import {OAuthPermissionGate} from '#/components/dialogs/OAuthPermissionGate'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {isColibriScopeGranted} from '../oauth'
import {feedCacheFor} from '../state/feedCache'
import {mountLiveSync} from '../state/liveSync'
import {type ColibriRuntime,createColibriRuntime} from './createColibriRuntime'

export type ColibriRuntimeStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'missing-scope'
  | 'error'

type ColibriRuntimeContextValue = {
  runtime: ColibriRuntime | null
  status: ColibriRuntimeStatus
  error: string
  retry: () => void
  liveStatus: string
}

const defaultValue: ColibriRuntimeContextValue = {
  runtime: null,
  status: 'idle',
  error: '',
  retry: () => {},
  liveStatus: 'closed',
}

const ColibriRuntimeContext =
  createContext<ColibriRuntimeContextValue>(defaultValue)
ColibriRuntimeContext.displayName = 'ColibriRuntimeContext'

export function useColibriRuntime() {
  return useContext(ColibriRuntimeContext)
}

export function useColibri() {
  const {runtime} = useColibriRuntime()
  return runtime
}

export function useColibriLiveStatus() {
  const {runtime} = useColibriRuntime()
  return useSyncExternalStore(
    subscribe => {
      if (!runtime) return () => {}
      return runtime.client.live.on('status', subscribe)
    },
    () => runtime?.client.live.status() ?? 'closed',
  )
}

/**
 * Owns the single Colibri client for the signed-in account. It never prompts
 * for OAuth; screens gate themselves with {@link ColibriAuthGate}, while DMs
 * remain reachable without a Colibri grant.
 */
export function ColibriRuntimeHost({children}: {children: React.ReactNode}) {
  const {currentAccount} = useSession()
  const oauthSession = useOAuthSession()
  const queryClient = useQueryClient()
  const currentAccountRef = useRef(currentAccount)
  currentAccountRef.current = currentAccount
  const oauthSessionRef = useRef(oauthSession)
  oauthSessionRef.current = oauthSession
  const queryClientRef = useRef(queryClient)
  queryClientRef.current = queryClient
  const did = currentAccount?.did
  const isOauth = !!currentAccount?.isOauthSession
  const [retryNonce, setRetryNonce] = useState(0)
  const [state, setState] = useState<{
    runtime: ColibriRuntime | null
    status: ColibriRuntimeStatus
    error: string
    liveStatus: string
  }>({
    runtime: null,
    status: 'idle',
    error: '',
    liveStatus: 'closed',
  })

  useEffect(() => {
    let cancelled = false
    let runtime: ColibriRuntime | null = null
    const account = currentAccountRef.current
    const sessionSource = oauthSessionRef.current
    if (!did || !isOauth || !sessionSource || !account) {
      setState({
        runtime: null,
        status: 'idle',
        error: '',
        liveStatus: 'closed',
      })
      return
    }

    setState({
      runtime: null,
      status: 'loading',
      error: '',
      liveStatus: 'closed',
    })
    void (async () => {
      try {
        const session = await restoreOAuthSession(did)
        const info = await session.getTokenInfo(false)
        if (cancelled) return
        if (!isColibriScopeGranted(info.scope)) {
          setState({
            runtime: null,
            status: 'missing-scope',
            error: '',
            liveStatus: 'closed',
          })
          return
        }
        runtime = createColibriRuntime({
          account,
          oauthSession: session,
        })
        if (cancelled) {
          runtime.close()
          return
        }
        const stopNetwork = listenNetworkConfirmed(() => {
          runtime?.client.live.retry()
        })
        const appStateSubscription = AppState.addEventListener(
          'change',
          next => {
            if (next === 'active') runtime?.client.live.retry()
          },
        )
        const stopStatus = runtime.client.live.on('status', status => {
          if (!cancelled) {
            setState(prev =>
              prev.runtime === runtime ? {...prev, liveStatus: status} : prev,
            )
          }
        })
        const stopLiveSync = mountLiveSync(runtime, queryClientRef.current)
        const feeds = feedCacheFor(runtime)
        // After the screen the user asked for has had its turn.
        const preloading = setTimeout(() => feeds.preload(), 3000)
        const previousClose = runtime.close
        runtime.close = () => {
          clearTimeout(preloading)
          feeds.dispose()
          stopLiveSync()
          stopNetwork()
          appStateSubscription.remove()
          stopStatus()
          previousClose()
        }
        setState({
          runtime,
          status: 'ready',
          error: '',
          liveStatus: runtime.client.live.status(),
        })
      } catch (error) {
        if (cancelled) return
        const message = error instanceof Error ? error.message : String(error)
        logger.warn('colibri runtime failed to start', {
          safeMessage: message,
        })
        setState({
          runtime: null,
          status: 'error',
          error: message,
          liveStatus: 'closed',
        })
      }
    })()

    return () => {
      cancelled = true
      runtime?.close()
    }
  }, [did, isOauth, retryNonce])

  return (
    <ColibriRuntimeContext.Provider
      value={{
        ...state,
        retry: () => setRetryNonce(value => value + 1),
      }}>
      {children}
    </ColibriRuntimeContext.Provider>
  )
}

/**
 * Wraps only the Spaces side of Chat. The Direct Messages entry stays outside
 * this gate so app-password accounts can always open their DMs.
 */
export function ColibriAuthGate({children}: {children: React.ReactNode}) {
  const {runtime, status, error, retry} = useColibriRuntime()
  const {t: l} = useLingui()
  const theme = useTheme()
  if (status === 'ready' && runtime) return children
  if (status === 'loading') {
    return (
      <View style={[a.flex_1, a.align_center, a.justify_center, a.p_2xl]}>
        <Loader size="lg" />
      </View>
    )
  }
  if (status === 'error') {
    return (
      <View style={[a.flex_1, a.align_center, a.justify_center, a.p_2xl, a.gap_md]}>
        <Text style={[a.text_lg, a.font_semi_bold]}>
          <Trans>Colibri could not start</Trans>
        </Text>
        <Text style={[a.text_center]}>
          {error || l`Check your connection and try again.`}
        </Text>
        <Button
          label={l`Try again`}
          onPress={retry}
          color="primary"
          size="large">
          <ButtonText>
            <Trans>Try again</Trans>
          </ButtonText>
        </Button>
      </View>
    )
  }
  return (
    <OAuthPermissionGate
      permission="colibri"
      standalone={false}
      style={[
        a.flex_1,
        a.align_center,
        a.justify_center,
        a.p_2xl,
        {maxWidth: 520, alignSelf: 'center'},
        theme.atoms.bg,
      ]}>
      {children}
    </OAuthPermissionGate>
  )
}
