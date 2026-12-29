import {useState} from 'react'
import {View} from 'react-native'
import {spaceSkey} from '@colibri-social/lib'
import {type ChannelView} from '@colibri-social/sdk'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {type NavigationProp} from '#/lib/routes/types'
import {atoms as a, web} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import * as TextField from '#/components/forms/TextField'
import {Text} from '#/components/Typography'
import {useCreateColibriThreadMutation} from '../state/threads'

export function StartThreadDialog({
  space,
  channel,
  channelView,
  onClose,
}: {
  space: string
  channel: string
  channelView: ChannelView
  onClose: () => void
}) {
  const {t: l} = useLingui()
  const navigation = useNavigation<NavigationProp>()
  const control = Dialog.useDialogControl()
  Dialog.useAutoOpen(control)
  const [name, setName] = useState('')
  const {mutate, isPending, error} = useCreateColibriThreadMutation()
  const submit = () => {
    if (!name.trim() || isPending) return
    mutate(
      {space, channel: channelView.space, name: name.trim()},
      {
        onSuccess: created => {
          const thread = spaceSkey(created.space)
          if (thread)
            control.close(() =>
              navigation.navigate('ColibriThread', {space, channel, thread}),
            )
        },
      },
    )
  }

  return (
    <Dialog.Outer control={control} onClose={onClose}>
      <Dialog.Handle />
      <Dialog.ScrollableInner
        label={l`Start a thread`}
        style={web({maxWidth: 420})}>
        <View style={[a.gap_md]}>
          <Text style={[a.text_lg, a.font_bold]}>
            <Trans>Start a thread in #{channelView.name}</Trans>
          </Text>
          <TextField.Root>
            <TextField.Input
              autoFocus
              label={l`Thread name`}
              placeholder={l`Thread name`}
              value={name}
              onChangeText={setName}
              onSubmitEditing={submit}
            />
          </TextField.Root>
          {error ? <Admonition type="error">{error.message}</Admonition> : null}
          <View style={[a.flex_row, a.gap_sm, a.justify_end]}>
            <Button
              label={l`Cancel`}
              color="secondary"
              size="small"
              onPress={() => control.close()}>
              <ButtonText>
                <Trans>Cancel</Trans>
              </ButtonText>
            </Button>
            <Button
              label={l`Create thread`}
              color="primary"
              size="small"
              disabled={!name.trim() || isPending}
              onPress={submit}>
              <ButtonText>
                <Trans>Create thread</Trans>
              </ButtonText>
            </Button>
          </View>
        </View>
        <Dialog.Close />
      </Dialog.ScrollableInner>
    </Dialog.Outer>
  )
}
