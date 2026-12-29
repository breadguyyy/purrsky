import {useWindowDimensions, View} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {useTheme} from '#/alf'
import * as Dialog from '#/components/Dialog'
import {Gif_Stroke2_Corner0_Rounded as GifIcon} from '#/components/icons/Gif'
import {ChatComposerIconButton} from '../ChatComposerBox'
import {GifPanel} from './GifPanel'
import {type GifPickerProps} from './types'

/** The composer's GIF button, which opens a sheet. */
export function GifPicker({onSelect}: GifPickerProps) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {height} = useWindowDimensions()
  const control = Dialog.useDialogControl()

  return (
    <>
      <ChatComposerIconButton label={l`GIF`} onPress={() => control.open()}>
        <GifIcon width={18} style={t.atoms.text_contrast_medium} />
      </ChatComposerIconButton>
      <Dialog.Outer control={control}>
        <Dialog.Handle />
        <Dialog.Inner label={l`GIFs`}>
          <View>
            <GifPanel
              height={height * 0.6}
              onSelect={gif => control.close(() => onSelect(gif))}
            />
          </View>
        </Dialog.Inner>
      </Dialog.Outer>
    </>
  )
}
