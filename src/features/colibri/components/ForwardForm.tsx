import {useState} from 'react'
import {View} from 'react-native'
import {nextTid} from '@colibri-social/lib'
import {type MessageView} from '@colibri-social/sdk'
import {Trans, useLingui} from '@lingui/react/macro'

import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import * as TextField from '#/components/forms/TextField'
import * as Toast from '#/components/Toast'
import {useColibriRuntime} from '../runtime/provider'
import {asColibriSpaceRef} from '../state/ids'
import {type MessageSurface} from './messageSurface'
import {ChoiceRow} from './SettingsKit'

/** Sends a copy of a message to another channel of the same Space. */
export function ForwardForm({
  message,
  surface,
  onClose,
}: {
  message: MessageView
  surface: MessageSurface
  onClose: () => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {runtime} = useColibriRuntime()
  const [target, setTarget] = useState('')
  const [comment, setComment] = useState('')

  const forward = () => {
    if (!runtime || !target) return
    runtime.outbox.enqueue({
      t: 'forward',
      from: asColibriSpaceRef(surface.channel),
      rkey: message.rkey,
      to: asColibriSpaceRef(target),
      text: comment.trim() || undefined,
      forwardRkey: nextTid(),
      message,
    })
    Toast.show(l`Message forwarded`)
    onClose()
  }

  return (
    <View
      style={[
        a.gap_sm,
        a.p_md,
        a.rounded_md,
        {maxWidth: 420},
        t.atoms.bg_contrast_25,
      ]}>
      <ChoiceRow
        label={l`Forward to`}
        value={target}
        options={[
          {value: '', label: l`Choose a channel`},
          ...surface.textChannels.map(channel => ({
            value: channel.space as string,
            label: `#${channel.name}`,
          })),
        ]}
        onChange={setTarget}
      />
      <TextField.Root>
        <TextField.Input
          label={l`Add a comment (optional)`}
          value={comment}
          onChangeText={setComment}
          onSubmitEditing={forward}
        />
      </TextField.Root>
      <View style={[a.flex_row, a.gap_sm]}>
        <Button
          label={l`Forward`}
          size="small"
          color="primary"
          disabled={!target}
          onPress={forward}>
          <ButtonText>
            <Trans>Forward</Trans>
          </ButtonText>
        </Button>
        <Button
          label={l`Cancel`}
          size="small"
          color="secondary"
          onPress={onClose}>
          <ButtonText>
            <Trans>Cancel</Trans>
          </ButtonText>
        </Button>
      </View>
    </View>
  )
}
