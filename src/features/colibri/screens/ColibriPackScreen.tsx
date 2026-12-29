import {useState} from 'react'
import {ScrollView, View} from 'react-native'
import {Image} from 'expo-image'
import {useLingui} from '@lingui/react/macro'
import {useQueryClient} from '@tanstack/react-query'

import {
  type CommonNavigatorParams,
  type NativeStackScreenProps,
} from '#/lib/routes/types'
import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {HoverPressable as Pressable} from '../components/HoverPressable'
import {ColibriAuthGate, useColibriRuntime} from '../runtime/provider'
import {colibriKeys} from '../state/keys'
import {
  useColibriEmojiCatalogQuery,
  useColibriEmojiLibraryQuery,
} from '../state/queries'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'ColibriPack'>

export function ColibriPackScreen({route}: Props) {
  return (
    <ColibriAuthGate>
      <PackView did={route.params.did} rkey={route.params.rkey} />
    </ColibriAuthGate>
  )
}

function PackView({did, rkey}: {did: string; rkey: string}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const queryClient = useQueryClient()
  const {runtime} = useColibriRuntime()
  const catalog = useColibriEmojiCatalogQuery(did)
  const library = useColibriEmojiLibraryQuery()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  const pack = catalog.data?.packs.find(
    entry => entry.id.split('/').pop() === rkey,
  )
  const follow = library.data?.follows.find(
    entry => entry.subject === pack?.id,
  )
  const emojis = pack
    ? catalog.data!.emojis.filter(emoji => pack.emojis.includes(emoji.id))
    : []

  const toggleFollow = async () => {
    if (!runtime || !pack || pending) return
    setPending(true)
    setError('')
    try {
      if (follow) {
        await runtime.client.emoji.unfollow({rkey: follow.rkey})
      } else {
        await runtime.client.emoji.follow({subject: pack.id})
      }
      await queryClient.invalidateQueries({
        queryKey: colibriKeys.emojiLibrary(),
      })
      await queryClient.invalidateQueries({
        queryKey: colibriKeys.emojiCatalog(did),
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setPending(false)
    }
  }

  if (catalog.isLoading) {
    return (
      <View style={[a.flex_1, a.align_center, a.justify_center]}>
        <Loader size="lg" />
      </View>
    )
  }
  if (!pack) {
    return (
      <View style={[a.flex_1, a.p_lg]}>
        <Text>
          {catalog.isError
            ? l`Could not load this emoji pack.`
            : l`This emoji pack could not be found.`}
        </Text>
      </View>
    )
  }

  return (
    <ScrollView
      style={[a.flex_1, t.atoms.bg]}
      contentContainerStyle={[a.p_lg, a.gap_md, {maxWidth: 640, width: '100%', alignSelf: 'center'}]}>
      <Text style={[a.text_2xl, a.font_bold]}>{pack.name}</Text>
      {pack.description ? (
        <Text style={[t.atoms.text_contrast_medium]}>{pack.description}</Text>
      ) : null}
      {error ? <Admonition type="error">{error}</Admonition> : null}
      <Pressable accessibilityRole="button"
        disabled={pending}
        onPress={() => void toggleFollow()}
        style={[
          a.p_md,
          a.rounded_md,
          a.align_center,
          t.atoms.bg_contrast_25,
          {opacity: pending ? 0.6 : 1},
        ]}>
        <Text style={[a.font_semi_bold]}>
          {follow ? l`Unfollow pack` : l`Follow pack`}
        </Text>
      </Pressable>
      <View style={[a.flex_row, a.flex_wrap, a.gap_md]}>
        {emojis.map(emoji => (
          <View
            key={emoji.id}
            style={[a.align_center, a.gap_xs, {width: 84}]}>
            <Image
              source={{uri: emoji.image}}
              style={{width: 64, height: 64}}
              contentFit="contain"
            />
            <Text
              numberOfLines={1}
              title={`:${emoji.name}:`}
              style={[a.text_xs]}>
              :{emoji.name}:
            </Text>
            {emoji.adultOnly ? (
              <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                18+
              </Text>
            ) : null}
          </View>
        ))}
      </View>
    </ScrollView>
  )
}
