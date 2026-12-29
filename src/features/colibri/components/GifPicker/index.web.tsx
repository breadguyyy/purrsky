import {View} from 'react-native'
import {useLingui} from '@lingui/react/macro'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'

import {useA11y} from '#/state/a11y'
import {atoms as a, useTheme} from '#/alf'
import {Gif_Stroke2_Corner0_Rounded as GifIcon} from '#/components/icons/Gif'
import * as Menu from '#/components/Menu'
import {ChatComposerIconButton} from '../ChatComposerBox'
import {GifPanel} from './GifPanel'
import {type GifPickerProps} from './types'

/** The composer's GIF button, with a popup like the emoji picker's. */
export function GifPicker({onSelect, onClosed}: GifPickerProps) {
  const {t: l} = useLingui()
  const t = useTheme()
  const control = Menu.useMenuControl()
  const {reduceMotionEnabled} = useA11y()

  return (
    <Menu.Root control={control}>
      <Menu.Trigger label={l`GIF`}>
        {({props}) => (
          <ChatComposerIconButton
            {...props}
            label={l`GIF`}
            active={!!control.isOpen}>
            <GifIcon width={18} style={t.atoms.text_contrast_medium} />
          </ChatComposerIconButton>
        )}
      </Menu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side="top"
          align="start"
          sideOffset={8}
          collisionPadding={8}
          aria-label={l`GIFs`}
          className="dropdown-menu-transform-origin dropdown-menu-constrain-size"
          onCloseAutoFocus={event => {
            event.preventDefault()
            onClosed?.()
          }}>
          <View
            style={[
              a.border,
              a.rounded_md,
              a.overflow_hidden,
              a.shadow_md,
              {width: 420, maxWidth: '100%'},
              t.atoms.bg,
              t.atoms.border_contrast_low,
              !reduceMotionEnabled && a.zoom_fade_in,
            ]}>
            <GifPanel
              height={440}
              onSelect={gif => {
                control.close()
                onSelect(gif)
              }}
            />
          </View>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </Menu.Root>
  )
}
