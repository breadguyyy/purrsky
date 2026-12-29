import {useLingui} from '@lingui/react/macro'

export type VoiceDevice = 'microphone' | 'camera'

export type DeviceProblem = {
  device: VoiceDevice
  reason: 'missing' | 'blocked' | 'busy'
}

const REASONS: Record<string, DeviceProblem['reason']> = {
  NotFoundError: 'missing',
  OverconstrainedError: 'missing',
  NotAllowedError: 'blocked',
  SecurityError: 'blocked',
  NotReadableError: 'busy',
  AbortError: 'busy',
}

/**
 * Recognizes a failed getUserMedia call. Browsers word these errors
 * differently, and none of the wordings mention the device, so only the name
 * is useful.
 */
export function deviceProblemOf(
  error: unknown,
  device: VoiceDevice,
): DeviceProblem | undefined {
  const name = (error as {name?: unknown} | null | undefined)?.name
  const reason = typeof name === 'string' ? REASONS[name] : undefined
  return reason && {device, reason}
}

export function useDeviceProblemText() {
  const {t: l} = useLingui()
  return ({device, reason}: DeviceProblem) => {
    const microphone = device === 'microphone'
    switch (reason) {
      case 'missing':
        return microphone ? l`No microphone found.` : l`No camera found.`
      case 'blocked':
        return microphone
          ? l`Microphone access is blocked. Allow it in your browser or system settings.`
          : l`Camera access is blocked. Allow it in your browser or system settings.`
      case 'busy':
        return microphone
          ? l`Your microphone couldn’t start. Another app may be using it.`
          : l`Your camera couldn’t start. Another app may be using it.`
    }
  }
}
