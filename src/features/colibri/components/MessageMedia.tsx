import {useState} from 'react'
import {Linking, View} from 'react-native'
import {useAudioPlayer, useAudioPlayerStatus} from 'expo-audio'
import {Image} from 'expo-image'
import {useVideoPlayer, VideoView} from 'expo-video'
import {type AttachmentView, type LinkEmbed} from '@colibri-social/sdk'
import {Trans, useLingui} from '@lingui/react/macro'

import {atoms as a, useTheme, web} from '#/alf'
import {Button, ButtonIcon} from '#/components/Button'
import {Download_Stroke2_Corner0_Rounded as DownloadIcon} from '#/components/icons/Download'
import {Pause_Filled_Corner0_Rounded as PauseIcon} from '#/components/icons/Pause'
import {Play_Filled_Corner0_Rounded as PlayIcon} from '#/components/icons/Play'
import {useLightboxControls} from '#/components/Lightbox/state'
import {type ImageSource} from '#/components/Lightbox/types'
import {Text} from '#/components/Typography'
import {IS_NATIVE, IS_WEB_TOUCH_DEVICE} from '#/env'
import {PackEmbed} from '#/features/bluemoji/packs/PackEmbed'
import {parsePackUrl} from '#/features/bluemoji/packs/url'
import {embedImageSources} from '../state/embedImages'
import {gifFromEmbed} from '../state/gifFavorites'
import {isVoiceMessage} from '../voice/voiceMessage'
import {formatDuration} from './formatDuration'
import {FavoriteGifButton} from './GifPicker/FavoriteGifButton'
import {HoverPressable as Pressable} from './HoverPressable'

type Size = {width: number; height: number}

const SINGLE_IMAGE: Size = {width: 420, height: 350}
const ONE_OF_MANY: Size = {width: 240, height: 240}
const EMBED_IMAGE: Size = {width: 396, height: 300}
/** Holds the space until an image of unknown size has loaded. */
const UNKNOWN_SIZE: Size = {width: 320, height: 180}

function sizeOf(media: {width?: number; height?: number}): Size | undefined {
  return media.width && media.height
    ? {width: media.width, height: media.height}
    : undefined
}

/** The size to show something at, never larger than it really is. */
export function fitWithin(size: Size, max: Size): Size {
  const scale = Math.min(1, max.width / size.width, max.height / size.height)
  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
  }
}

function lightboxImage(image: {
  url: string
  previewUrl?: string
  width?: number
  height?: number
  alt?: string
  name?: string
}): ImageSource {
  const dimensions = sizeOf(image) ?? null
  return {
    uri: image.url,
    thumbUri: image.previewUrl || image.url,
    dimensions,
    thumbDimensions: dimensions,
    thumbRect: null,
    alt: image.alt,
    downloadName: image.name,
    type: 'image',
  }
}

function useOpenImages() {
  const {openLightbox} = useLightboxControls()
  return (images: ImageSource[], index: number) => openLightbox({images, index})
}

/** An image at its own proportions, which opens in the image viewer. */
function ChatImage({
  uris,
  size,
  max,
  label,
  onPress,
  onError,
}: {
  /** Where to load it from. The rest are tried in order if the first fails. */
  uris: string[]
  size: Size | undefined
  max: Size
  label: string
  onPress: () => void
  onError?: () => void
}) {
  const t = useTheme()
  const [measured, setMeasured] = useState<Size | undefined>()
  const [attempt, setAttempt] = useState(0)
  const real = size ?? measured ?? UNKNOWN_SIZE
  const box = fitWithin(real, max)

  if (attempt >= uris.length) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => setAttempt(0)}
        style={({hovered, pressed}) => [
          a.self_start,
          a.p_md,
          a.rounded_md,
          hovered || pressed ? t.atoms.bg_contrast_50 : t.atoms.bg_contrast_25,
        ]}>
        <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
          <Trans>This image could not be loaded. Press to try again.</Trans>
        </Text>
      </Pressable>
    )
  }

  return (
    <Pressable
      accessibilityRole="imagebutton"
      accessibilityLabel={label}
      accessibilityHint=""
      onPress={onPress}
      style={({hovered, pressed}) => [
        a.rounded_md,
        a.overflow_hidden,
        a.transition_opacity,
        t.atoms.bg_contrast_25,
        {
          width: box.width,
          maxWidth: '100%',
          aspectRatio: real.width / real.height,
          opacity: pressed ? 0.8 : hovered ? 0.92 : 1,
        },
        web({cursor: 'zoom-in'}),
      ]}>
      <Image
        source={{uri: uris[attempt]}}
        style={[a.w_full, a.h_full]}
        contentFit="cover"
        accessibilityIgnoresInvertColors
        onLoad={({source}) => {
          if (!size) setMeasured(sizeOf(source))
        }}
        onError={() => {
          setAttempt(attempt + 1)
          if (attempt === uris.length - 1) onError?.()
        }}
      />
    </Pressable>
  )
}

export function MessageAttachments({
  attachments,
  onRefresh,
}: {
  attachments: readonly AttachmentView[]
  /** Attachment links expire. This asks for new ones. */
  onRefresh: () => void
}) {
  const {t: l} = useLingui()
  const openImages = useOpenImages()
  const images = attachments.filter(isImage)
  const others = attachments.filter(attachment => !isImage(attachment))
  const max = images.length > 1 ? ONE_OF_MANY : SINGLE_IMAGE

  const open = (image: AttachmentView) => {
    // Paging must not run into a spoiler that is still covered.
    const shown = images.filter(entry => entry === image || !entry.spoiler)
    openImages(shown.map(lightboxImage), shown.indexOf(image))
  }

  return (
    <View style={[a.gap_sm, a.mt_xs]}>
      {images.length ? (
        <View style={[a.flex_row, a.flex_wrap, a.gap_xs]}>
          {images.map((image, index) => (
            <Spoiler key={`${image.url}:${index}`} hidden={!!image.spoiler}>
              <ChatImage
                uris={[image.previewUrl || image.url]}
                size={sizeOf(image)}
                max={max}
                label={image.alt || l`Open image`}
                onPress={() => open(image)}
                onError={onRefresh}
              />
            </Spoiler>
          ))}
        </View>
      ) : null}
      {others.map((attachment, index) => (
        <Spoiler
          key={`${attachment.url}:${index}`}
          hidden={!!attachment.spoiler}>
          <OtherAttachment attachment={attachment} />
        </Spoiler>
      ))}
    </View>
  )
}

function isImage(attachment: AttachmentView) {
  return attachment.mimeType.startsWith('image/')
}

function Spoiler({
  hidden,
  children,
}: {
  hidden: boolean
  children: React.ReactNode
}) {
  const t = useTheme()
  const [revealed, setRevealed] = useState(false)
  if (!hidden || revealed) return children
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => setRevealed(true)}
      style={[a.p_md, a.rounded_md, a.self_start, t.atoms.bg_contrast_25]}>
      <Text style={[a.text_sm, a.font_semi_bold]}>
        <Trans>Spoiler – show</Trans>
      </Text>
    </Pressable>
  )
}

function OtherAttachment({attachment}: {attachment: AttachmentView}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const isVoice = isVoiceMessage(attachment)

  // WebM and MP4 recordings can't be told from videos by their type.
  if (attachment.mimeType.startsWith('video/') && !isVoice) {
    return (
      <VideoAttachment
        uri={attachment.url}
        size={sizeOf(attachment)}
        label={attachment.alt || attachment.name || l`Video`}
      />
    )
  }
  if (isVoice || attachment.mimeType.startsWith('audio/')) {
    return (
      <AudioAttachment
        uri={attachment.url}
        label={isVoice ? l`Voice message` : attachment.name || l`Audio`}
      />
    )
  }
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => void Linking.openURL(attachment.url)}
      style={({hovered, pressed}) => [
        a.flex_row,
        a.align_center,
        a.self_start,
        a.gap_sm,
        a.p_md,
        a.rounded_md,
        a.transition_color,
        {maxWidth: '100%'},
        hovered || pressed ? t.atoms.bg_contrast_50 : t.atoms.bg_contrast_25,
      ]}>
      <DownloadIcon width={18} style={t.atoms.text_contrast_medium} />
      <Text
        style={[a.flex_shrink, a.font_semi_bold]}
        numberOfLines={1}
        title={attachment.name || l`File`}>
        {attachment.name || l`File`}
      </Text>
      {attachment.size ? (
        <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
          {formatBytes(attachment.size)}
        </Text>
      ) : null}
    </Pressable>
  )
}

function formatBytes(bytes: number) {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function VideoAttachment({
  uri,
  size,
  label,
}: {
  uri: string
  size: Size | undefined
  label: string
}) {
  const player = useVideoPlayer(uri, p => {
    p.loop = true
    p.muted = true
  })
  // expo-video types VideoView's web player as the web implementation while
  // useVideoPlayer exposes the shared player type.
  const viewPlayer = player as never
  const real = size ?? {width: 420, height: 236}
  return (
    <VideoView
      player={viewPlayer}
      style={[
        a.rounded_md,
        {
          width: fitWithin(real, SINGLE_IMAGE).width,
          maxWidth: '100%',
          aspectRatio: real.width / real.height,
        },
      ]}
      contentFit="contain"
      nativeControls
      accessibilityLabel={label}
      accessibilityHint=""
    />
  )
}

function AudioAttachment({uri, label}: {uri: string; label: string}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const player = useAudioPlayer(uri)
  const status = useAudioPlayerStatus(player)
  const [trackWidth, setTrackWidth] = useState(0)
  // Recordings made by a browser don't say how long they are.
  const duration = Number.isFinite(status.duration) ? status.duration : 0
  const progress = duration ? Math.min(1, status.currentTime / duration) : 0

  const toggle = () => {
    if (status.playing) {
      player.pause()
      return
    }
    if (status.didJustFinish || (duration && progress >= 1)) {
      void player.seekTo(0)
    }
    player.play()
  }

  return (
    <View
      style={[
        a.flex_row,
        a.align_center,
        a.gap_md,
        a.p_sm,
        a.pr_md,
        a.rounded_md,
        {width: 320, maxWidth: '100%'},
        t.atoms.bg_contrast_25,
      ]}>
      <Button
        label={status.playing ? l`Pause` : l`Play`}
        size="small"
        shape="round"
        color="primary"
        onPress={toggle}>
        <ButtonIcon icon={status.playing ? PauseIcon : PlayIcon} />
      </Button>
      <View style={[a.flex_1, a.gap_xs]}>
        <View style={[a.flex_row, a.align_center, a.gap_sm]}>
          <Text
            numberOfLines={1}
            title={label}
            style={[a.flex_1, a.text_sm, a.font_semi_bold]}>
            {label}
          </Text>
          <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
            {duration
              ? `${formatDuration(status.currentTime)} / ${formatDuration(duration)}`
              : formatDuration(status.currentTime)}
          </Text>
        </View>
        {duration ? (
          <Pressable
            accessibilityRole="adjustable"
            accessibilityLabel={l`Seek`}
            accessibilityHint=""
            onLayout={event => setTrackWidth(event.nativeEvent.layout.width)}
            onPress={event => {
              if (!trackWidth) return
              const at = event.nativeEvent.locationX / trackWidth
              void player.seekTo(Math.max(0, Math.min(1, at)) * duration)
            }}
            style={[a.py_xs]}>
            <View
              pointerEvents="none"
              style={[
                a.rounded_full,
                a.overflow_hidden,
                {height: 4},
                t.atoms.bg_contrast_100,
              ]}>
              <View
                style={[
                  a.h_full,
                  a.rounded_full,
                  {
                    width: `${progress * 100}%`,
                    backgroundColor: t.palette.primary_500,
                  },
                ]}
              />
            </View>
          </Pressable>
        ) : null}
      </View>
    </View>
  )
}

/** Whether a preview is nothing but a picture, like a GIF. */
export function isPictureEmbed(embed: LinkEmbed) {
  return !!embed.image && !embed.title && !embed.description && !embed.post
}

export function MessageEmbed({
  embed,
  onLink,
}: {
  embed: LinkEmbed
  onLink: (uri: string) => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const openImages = useOpenImages()
  const [hovered, setHovered] = useState(false)
  const media = (embed.media ?? []).filter(
    item => item.kind === 'image' || item.previewUrl,
  )
  const pictures = media.length
    ? media.map(item => ({
        ...item,
        url: item.kind === 'image' ? item.url : item.previewUrl!,
      }))
    : embed.image
      ? [embed.image]
      : []
  const picture = pictures[0]

  if (parsePackUrl(embed.uri)) {
    return (
      <View style={[a.self_start, {width: 432, maxWidth: '100%'}]}>
        <PackEmbed
          view={{
            uri: embed.uri,
            title: embed.title ?? '',
            description: embed.description ?? '',
          }}
        />
      </View>
    )
  }

  const image = picture ? (
    <ChatImage
      uris={embedImageSources(
        ('previewUrl' in picture && picture.previewUrl) || picture.url,
      )}
      size={sizeOf(picture)}
      max={isPictureEmbed(embed) ? SINGLE_IMAGE : EMBED_IMAGE}
      label={picture.alt || l`Open image`}
      onPress={() =>
        openImages(
          pictures.map(entry =>
            lightboxImage({...entry, url: embedImageSources(entry.url)[0]}),
          ),
          0,
        )
      }
    />
  ) : null

  if (isPictureEmbed(embed)) {
    const gif = gifFromEmbed(embed)
    return (
      <View
        style={[a.self_start, a.relative, {maxWidth: '100%'}]}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}>
        {image}
        {gif && (hovered || IS_NATIVE || IS_WEB_TOUCH_DEVICE) ? (
          <FavoriteGifButton gif={gif} />
        ) : null}
      </View>
    )
  }

  const source = embed.provider?.name || embed.siteName
  return (
    <View
      style={[
        a.self_start,
        a.rounded_md,
        a.p_md,
        a.gap_xs,
        {maxWidth: 432, borderLeftWidth: 3},
        t.atoms.bg_contrast_25,
        {borderLeftColor: embed.themeColor || t.palette.primary_500},
      ]}>
      {source ? (
        <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>{source}</Text>
      ) : null}
      {embed.title ? (
        <Pressable
          accessibilityRole="link"
          onPress={() => onLink(embed.uri)}
          style={[a.self_start]}>
          <Text style={[a.font_semi_bold, {color: t.palette.primary_500}]}>
            {embed.title}
          </Text>
        </Pressable>
      ) : null}
      {embed.description ? (
        <Text numberOfLines={3} style={[a.text_sm, a.leading_snug]}>
          {embed.description}
        </Text>
      ) : null}
      {image ? <View style={[a.mt_xs]}>{image}</View> : null}
    </View>
  )
}
