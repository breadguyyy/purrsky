import {useEffect, useState} from 'react'
import {View} from 'react-native'
import {Trans} from '@lingui/react/macro'

import {atoms as a, useTheme} from '#/alf'
import {Text} from '#/components/Typography'
import {formatDuration} from './formatDuration'

/** Takes the place of the text field while a voice message is recorded. */
export function VoiceRecordingBar({
  startedAt,
}: {
  /** Unset until the microphone is ready. */
  startedAt: number | undefined
}) {
  const t = useTheme()
  const [now, setNow] = useState(startedAt ?? 0)

  useEffect(() => {
    if (!startedAt) return
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [startedAt])

  return (
    <View
      style={[a.flex_row, a.align_center, a.gap_sm, a.px_md, a.pt_md, a.pb_xs]}>
      <View
        style={[
          a.rounded_full,
          {
            width: 10,
            height: 10,
            backgroundColor: t.palette.negative_500,
            opacity: startedAt ? 1 : 0.4,
          },
        ]}
      />
      <Text style={[a.flex_1, a.text_md, t.atoms.text]}>
        {startedAt ? (
          <Trans>Recording voice message</Trans>
        ) : (
          <Trans>Waiting for your microphone…</Trans>
        )}
      </Text>
      {startedAt ? (
        <Text style={[a.text_md, {fontVariant: ['tabular-nums']}]}>
          {formatDuration((now - startedAt) / 1000)}
        </Text>
      ) : null}
    </View>
  )
}
