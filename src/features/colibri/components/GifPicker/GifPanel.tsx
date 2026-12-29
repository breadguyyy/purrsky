import {useEffect, useRef, useState} from 'react'
import {ScrollView, TextInput, View} from 'react-native'
import {Image} from 'expo-image'
import {type GifView} from '@colibri-social/sdk'
import {Trans, useLingui} from '@lingui/react/macro'

import {useDebouncedValue} from '#/lib/hooks/useDebouncedValue'
import {atoms as a, useTheme} from '#/alf'
import {ArrowLeft_Stroke2_Corner0_Rounded as BackIcon} from '#/components/icons/Arrow'
import {MagnifyingGlass_Stroke2_Corner0_Rounded as SearchIcon} from '#/components/icons/MagnifyingGlass'
import {Star_Filled_Corner0_Rounded as StarIcon} from '#/components/icons/Star'
import {Trending3_Stroke2_Corner1_Rounded as TrendingIcon} from '#/components/icons/Trending'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {IS_NATIVE, IS_WEB, IS_WEB_TOUCH_DEVICE} from '#/env'
import {useGifFavorites} from '../../state/gifFavorites'
import {
  useColibriGifCategoriesQuery,
  useColibriGifSearchQuery,
  useColibriTrendingGifsQuery,
} from '../../state/queries'
import {HoverPressable as Pressable} from '../HoverPressable'
import {FavoriteGifButton} from './FavoriteGifButton'

type Section = 'favorites' | 'trending'

/** Searches GIFs, with the user's favorites and popular topics to start from. */
export function GifPanel({
  height,
  onSelect,
}: {
  height: number
  onSelect: (gif: GifView) => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const input = useRef<React.ComponentRef<typeof TextInput>>(null)
  const [query, setQuery] = useState('')
  const [section, setSection] = useState<Section | undefined>()
  const typed = query.trim()
  const search = useDebouncedValue(typed, 300)
  const {favorites} = useGifFavorites()
  const trending = useColibriTrendingGifsQuery()
  const results = useColibriGifSearchQuery(search)

  useEffect(() => {
    if (!IS_WEB || IS_WEB_TOUCH_DEVICE) return
    // The popup takes focus for itself right after it opens.
    const frame = requestAnimationFrame(() => input.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [])

  const heading =
    !typed && section === 'favorites'
      ? l`Favorites`
      : !typed && section === 'trending'
        ? l`Trending GIFs`
        : undefined

  return (
    <View style={[a.w_full, {height}]}>
      <View style={[a.flex_row, a.align_center, a.gap_sm, a.p_sm]}>
        {typed || section ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={l`Back to GIF categories`}
            accessibilityHint=""
            onPress={() => {
              setQuery('')
              setSection(undefined)
            }}
            style={[a.p_xs]}>
            <BackIcon width={18} style={t.atoms.text} />
          </Pressable>
        ) : null}
        {heading ? (
          <Text style={[a.flex_1, a.text_md, a.font_semi_bold, a.py_xs]}>
            {heading}
          </Text>
        ) : (
          <View
            style={[
              a.flex_1,
              a.flex_row,
              a.align_center,
              a.gap_sm,
              a.px_sm,
              a.rounded_md,
              t.atoms.bg_contrast_50,
            ]}>
            <SearchIcon width={16} style={t.atoms.text_contrast_medium} />
            <TextInput
              ref={input}
              accessibilityLabel={l`Search GIFs`}
              accessibilityHint=""
              value={query}
              onChangeText={setQuery}
              placeholder={l`Search GIFs`}
              placeholderTextColor={t.atoms.text_contrast_medium.color}
              style={[a.flex_1, a.py_sm, a.text_sm, t.atoms.text]}
            />
          </View>
        )}
      </View>
      <ScrollView
        style={[a.flex_1]}
        contentContainerStyle={[a.px_sm, a.pb_sm]}
        keyboardShouldPersistTaps="handled">
        {typed ? (
          <GifGrid
            gifs={results.data?.gifs}
            loading={search !== typed || results.isLoading}
            failed={results.isError}
            empty={l`No GIFs found.`}
            onSelect={onSelect}
          />
        ) : section === 'favorites' ? (
          <GifGrid
            gifs={favorites}
            empty={l`Press the star on a GIF to keep it here.`}
            onSelect={onSelect}
          />
        ) : section === 'trending' ? (
          <GifGrid
            gifs={trending.data?.gifs}
            loading={trending.isLoading}
            failed={trending.isError}
            empty={l`No GIFs found.`}
            onSelect={onSelect}
          />
        ) : (
          <Categories
            favorite={favorites[0]}
            trending={trending.data?.gifs[0]}
            onSection={setSection}
            onSearch={setQuery}
          />
        )}
      </ScrollView>
    </View>
  )
}

function Categories({
  favorite,
  trending,
  onSection,
  onSearch,
}: {
  favorite: GifView | undefined
  trending: GifView | undefined
  onSection: (section: Section) => void
  onSearch: (query: string) => void
}) {
  const {t: l} = useLingui()
  const categories = useColibriGifCategoriesQuery()
  return (
    <View style={[a.flex_row, a.flex_wrap, a.gap_sm]}>
      <CategoryTile
        label={l`Favorites`}
        icon={StarIcon}
        image={favorite?.previewUrl}
        onPress={() => onSection('favorites')}
      />
      <CategoryTile
        label={l`Trending GIFs`}
        icon={TrendingIcon}
        image={trending?.previewUrl}
        onPress={() => onSection('trending')}
      />
      {categories.data?.map(category => (
        <CategoryTile
          key={category.name}
          label={category.name}
          image={category.previewUrl}
          onPress={() => onSearch(category.name)}
        />
      ))}
    </View>
  )
}

function CategoryTile({
  label,
  icon: Icon,
  image,
  onPress,
}: {
  label: string
  icon?: typeof StarIcon
  image?: string
  onPress: () => void
}) {
  const t = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint=""
      onPress={onPress}
      style={({hovered, pressed}) => [
        a.relative,
        a.overflow_hidden,
        a.align_center,
        a.justify_center,
        a.rounded_md,
        a.transition_transform,
        {flexGrow: 1, flexBasis: '45%', height: 88},
        t.atoms.bg_contrast_100,
        {transform: [{scale: pressed ? 0.98 : hovered ? 1.02 : 1}]},
      ]}>
      {image ? (
        <Image
          source={{uri: image}}
          style={[a.absolute, a.inset_0]}
          contentFit="cover"
          accessibilityIgnoresInvertColors
        />
      ) : null}
      <View
        style={[a.absolute, a.inset_0, {backgroundColor: 'rgba(0,0,0,0.5)'}]}
      />
      <View style={[a.flex_row, a.align_center, a.gap_xs, a.px_sm]}>
        {Icon ? <Icon width={18} style={{color: t.palette.white}} /> : null}
        <Text
          numberOfLines={1}
          style={[a.text_md, a.font_semi_bold, {color: t.palette.white}]}>
          {label}
        </Text>
      </View>
    </Pressable>
  )
}

/** Fills two columns, always adding to the shorter one. */
function toColumns(gifs: readonly GifView[]) {
  const columns = [
    {height: 0, gifs: [] as GifView[]},
    {height: 0, gifs: [] as GifView[]},
  ]
  for (const gif of gifs) {
    const column =
      columns[0].height <= columns[1].height ? columns[0] : columns[1]
    column.gifs.push(gif)
    column.height += gif.height / gif.width
  }
  return columns
}

function GifGrid({
  gifs = [],
  loading = false,
  failed = false,
  empty,
  onSelect,
}: {
  gifs?: readonly GifView[]
  loading?: boolean
  failed?: boolean
  empty: string
  onSelect: (gif: GifView) => void
}) {
  const t = useTheme()
  if (loading || !gifs.length) {
    return (
      <View style={[a.align_center, a.p_2xl]}>
        {loading ? (
          <Loader size="lg" />
        ) : (
          <Text style={[a.text_center, t.atoms.text_contrast_medium]}>
            {failed ? <Trans>Could not load GIFs.</Trans> : empty}
          </Text>
        )}
      </View>
    )
  }
  return (
    <View style={[a.flex_row, a.gap_sm]}>
      {toColumns(gifs).map((column, index) => (
        <View key={index} style={[a.flex_1, a.gap_sm]}>
          {column.gifs.map(gif => (
            <GifTile key={gif.url} gif={gif} onPress={() => onSelect(gif)} />
          ))}
        </View>
      ))}
    </View>
  )
}

function GifTile({gif, onPress}: {gif: GifView; onPress: () => void}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const [hovered, setHovered] = useState(false)
  const {isFavorite} = useGifFavorites()
  return (
    <View
      style={[a.relative]}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={gif.title || l`Send GIF`}
        accessibilityHint=""
        onPress={onPress}
        style={[
          a.w_full,
          a.overflow_hidden,
          a.rounded_md,
          {aspectRatio: gif.width / gif.height},
          t.atoms.bg_contrast_50,
        ]}>
        <Image
          source={{uri: gif.previewUrl || gif.url}}
          style={[a.w_full, a.h_full]}
          contentFit="cover"
          accessibilityIgnoresInvertColors
        />
      </Pressable>
      {hovered || IS_NATIVE || IS_WEB_TOUCH_DEVICE || isFavorite(gif.url) ? (
        <FavoriteGifButton gif={gif} />
      ) : null}
    </View>
  )
}
