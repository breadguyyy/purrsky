import {useState} from 'react'

import {UITextView} from '#/platform/ui-text-view'
import {
  atoms as a,
  native,
  platform,
  type TextStyleProp,
  useAlf,
  useTheme,
  utils,
  web,
} from '#/alf'
import {normalizeTextStyles, type TextProps} from '#/alf/typography'
import {Portal} from '#/components/Portal'
import {IS_WEB} from '#/env'
import {GradientNameText} from '#/features/avatarDecorations/GradientNameText'
import {nameGradientTextStyle} from '#/features/avatarDecorations/nameGradientStyle'

export type {TextProps}
export {Text as Span} from 'react-native'

/**
 * Our main text component. Use this most of the time.
 */
export function Text(props: TextProps) {
  if (IS_WEB && props.title) {
    return <WithHoverTitle {...props} />
  }
  return <TextInner {...props} />
}

function WithHoverTitle({title, dataSet, ...rest}: TextProps) {
  const [position, setPosition] = useState<{
    left: number
    top: number
    above: boolean
  } | null>(null)

  const onPointerEnter = (event: {currentTarget: unknown}) => {
    const element = event.currentTarget as HTMLElement | null
    if (!element || !('scrollWidth' in element)) return
    const ellipsized =
      element.scrollWidth > element.clientWidth + 1 ||
      element.scrollHeight > element.clientHeight + 1
    if (!ellipsized) {
      setPosition(null)
      return
    }
    const rect = element.getBoundingClientRect()
    const above = rect.bottom + 40 > window.innerHeight
    setPosition({
      left: rect.left + rect.width / 2,
      top: above ? rect.top - 8 : rect.bottom + 8,
      above,
    })
  }

  return (
    <>
      <TextInner
        {...rest}
        dataSet={dataSet}
        onPointerEnter={onPointerEnter}
        onPointerLeave={() => setPosition(null)}
      />
      {position && title ? (
        <Portal>
          <div
            style={{
              position: 'fixed',
              zIndex: 9999,
              pointerEvents: 'none',
              left: position.left,
              top: position.top,
              transform: position.above
                ? 'translate(-50%, -100%)'
                : 'translateX(-50%)',
              padding: '4px 10px',
              borderRadius: 10,
              background: 'var(--backgroundLight)',
              color: 'var(--text)',
              whiteSpace: 'nowrap',
              fontSize: 12,
              lineHeight: 1.35,
              boxShadow: '0 4px 16px rgba(0, 0, 0, 0.25)',
            }}>
            {title}
          </div>
        </Portal>
      ) : null}
    </>
  )
}

function TextInner({
  children,
  emoji,
  gradient,
  style,
  selectable,
  title: _title,
  dataSet,
  numberOfLines,
  allowFontScaling = true,
  ...rest
}: TextProps) {
  const {fonts, flags} = useAlf()
  const t = useTheme()
  const s = normalizeTextStyles(
    [
      a.text_sm,
      t.atoms.text,
      a.leading_snug,
      web(numberOfLines === 1 && numberOfLinesClippingFix),
      style,
      // Last so `color: transparent` beats the theme text color.
      web(gradient && nameGradientTextStyle(gradient)),
    ],
    {
      fontScale: allowFontScaling ? fonts.scaleMultiplier : 1,
      fontFamily: fonts.family,
      fontLetterSpacing: fonts.letterSpacing,
      flags,
    },
  )

  const shared = {
    uiTextView: true,
    selectable,
    numberOfLines,
    style: s,
    dataSet,
    allowFontScaling,
    ...native({
      selectionColor: platform({
        ios: t.palette.primary_500,
        default: utils.alpha(t.palette.primary_500, 0.4),
      }),
    }),
    ...rest,
  }

  return (
    <UITextView {...shared}>
      {gradient && typeof children === 'string' ? (
        <GradientNameText gradient={gradient}>{children}</GradientNameText>
      ) : (
        children
      )}
    </UITextView>
  )
}

function createHeadingElement({level}: {level: number}) {
  return function HeadingElement({style, ...rest}: TextProps) {
    const attr =
      web({
        role: 'heading',
        'aria-level': level,
      }) || {}
    return <Text {...attr} {...rest} style={style} />
  }
}

/*
 * Use semantic components when it's beneficial to the user or to a web scraper
 */
export const H1 = createHeadingElement({level: 1})
export const H2 = createHeadingElement({level: 2})
export const H3 = createHeadingElement({level: 3})
export const H4 = createHeadingElement({level: 4})
export const H5 = createHeadingElement({level: 5})
export const H6 = createHeadingElement({level: 6})
export function P({style, ...rest}: TextProps) {
  const attr =
    web({
      role: 'paragraph',
    }) || {}
  return (
    <Text {...attr} {...rest} style={[a.text_md, a.leading_relaxed, style]} />
  )
}

/**
 * HACKFIX: React Native Web applies `overflow: hidden` to
 * text when using the `numberOfLines` prop, which causes it to clip
 * ascenders/descenders. It only needs to be doing this for the X axis,
 * so override the style with `overflowX: 'hidden'`.
 * Note this only works for `numberOfLines={1}` -sfn
 *
 * @see https://github.com/necolas/react-native-web/pull/2836
 */
const numberOfLinesClippingFix = {
  overflowY: 'visible',
  overflowX: 'clip',
  // mimic browser default behavior of `min-width: 0` on `overflow: hidden`
  // elements to allow text to shrink smaller than its intrinsic width when
  // necessary
  minWidth: 0,
  // this is neater and supports vertical writing modes, but it's only baseline newly available
  // overflowInline: 'clip',
} satisfies React.CSSProperties as TextStyleProp
