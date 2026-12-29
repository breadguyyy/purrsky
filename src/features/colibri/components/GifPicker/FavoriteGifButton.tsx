import {type GifView} from '@colibri-social/sdk'
import {useLingui} from '@lingui/react/macro'

import {atoms as a, useTheme} from '#/alf'
import {
  Star_Filled_Corner0_Rounded as StarFilledIcon,
  Star_Stroke2_Corner0_Rounded as StarIcon,
} from '#/components/icons/Star'
import {useGifFavorites} from '../../state/gifFavorites'
import {HoverPressable as Pressable} from '../HoverPressable'

/** Saves or removes a favorite GIF. Sits in the corner of the GIF itself. */
export function FavoriteGifButton({gif}: {gif: GifView}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {isFavorite, toggle} = useGifFavorites()
  const active = isFavorite(gif.url)
  const Icon = active ? StarFilledIcon : StarIcon

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        active ? l`Remove from favorites` : l`Add to favorites`
      }
      accessibilityHint=""
      accessibilityState={{selected: active}}
      onPress={() => void toggle(gif)}
      style={({hovered, pressed}) => [
        a.absolute,
        a.align_center,
        a.justify_center,
        a.rounded_full,
        a.transition_transform,
        {
          top: 6,
          right: 6,
          width: 28,
          height: 28,
          backgroundColor: 'rgba(0,0,0,0.6)',
          transform: [{scale: pressed ? 0.9 : hovered ? 1.12 : 1}],
        },
      ]}>
      <Icon
        width={16}
        style={{color: active ? t.palette.yellow : t.palette.white}}
      />
    </Pressable>
  )
}
