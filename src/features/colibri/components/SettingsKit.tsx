import {
  Children,
  type ComponentType,
  type ReactNode,
  useRef,
  useState,
} from 'react'
import {Pressable, ScrollView, useWindowDimensions, View} from 'react-native'
import {Image} from 'expo-image'
import {useLingui} from '@lingui/react/macro'

import {atoms as a, useBreakpoints, useTheme, web} from '#/alf'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import * as SegmentedControl from '#/components/forms/SegmentedControl'
import * as TextField from '#/components/forms/TextField'
import * as Toggle from '#/components/forms/Toggle'
import {Check_Stroke2_Corner0_Rounded as CheckIcon} from '#/components/icons/Check'
import {type Props as SVGIconProps} from '#/components/icons/common'
import * as Layout from '#/components/Layout'
import {Loader} from '#/components/Loader'
import * as Select from '#/components/Select'
import {Text} from '#/components/Typography'
import {IS_WEB} from '#/env'
import {DecorationColorField} from '#/features/avatarDecorations/editor/DecorationColorField'
import {HoverPressable} from './HoverPressable'

export type SettingsNavGroup<T extends string> = {
  key: string
  label?: string
  items: {
    key: T
    label: string
    icon: ComponentType<SVGIconProps>
    destructive?: boolean
  }[]
}

const NAV_WIDTH = 208
/** Largest width of the floating window that holds settings on desktop. */
const WINDOW_MAX_WIDTH = 1040
/** App rail, Space rail, channel list and the window's own margin. */
const WINDOW_SURROUND = 360
const COMPACT_BELOW = 640

/**
 * Settings navigation beside its page, or above it when there is no room.
 */
export function SettingsShell<T extends string>({
  title,
  navTitle,
  groups,
  selected,
  onSelect,
  children,
}: {
  /** Header title, shown when settings fill the screen. */
  title: string
  /** Heading above the navigation, for settings that belong to something. */
  navTitle?: string
  groups: SettingsNavGroup<T>[]
  selected: T
  onSelect: (key: T) => void
  children: ReactNode
}) {
  const t = useTheme()
  const {width} = useWindowDimensions()
  const {gtMobile} = useBreakpoints()
  const floating = IS_WEB && gtMobile
  const available = floating
    ? Math.min(WINDOW_MAX_WIDTH, width - WINDOW_SURROUND)
    : width
  const compact = available < COMPACT_BELOW
  const strip = useRef<React.ComponentRef<typeof ScrollView>>(null)

  const page = (
    <ScrollView
      // A fresh scroll position for each page.
      key={selected}
      style={[a.flex_1]}
      contentContainerStyle={[
        a.w_full,
        a.gap_xl,
        a.self_center,
        compact ? a.p_lg : a.p_2xl,
        {maxWidth: 680, paddingBottom: 48},
      ]}>
      {children}
    </ScrollView>
  )

  if (compact) {
    return (
      <View style={[a.flex_1, t.atoms.bg]}>
        {floating ? null : (
          <Layout.Header.Outer noBottomBorder>
            <Layout.Header.BackButton />
            <Layout.Header.Content>
              <Layout.Header.TitleText>{title}</Layout.Header.TitleText>
            </Layout.Header.Content>
            <Layout.Header.Slot />
          </Layout.Header.Outer>
        )}
        <ScrollView
          ref={strip}
          horizontal
          accessibilityRole="tablist"
          showsHorizontalScrollIndicator={false}
          style={[
            a.border_b,
            t.atoms.border_contrast_low,
            {flexGrow: 0, flexShrink: 0},
          ]}
          contentContainerStyle={[a.gap_2xs, a.px_md, a.py_sm]}>
          {groups
            .flatMap(group => group.items)
            .map(item => (
              <NavItem
                key={item.key}
                item={item}
                active={item.key === selected}
                compact
                onPress={() => onSelect(item.key)}
                // Opening a page by link can select a tab past the edge.
                onActiveLayout={x =>
                  strip.current?.scrollTo({
                    x: Math.max(0, x - 48),
                    animated: false,
                  })
                }
              />
            ))}
        </ScrollView>
        {page}
      </View>
    )
  }

  return (
    <View style={[a.flex_1, a.flex_row, t.atoms.bg]}>
      <ScrollView
        accessibilityRole="tablist"
        // ScrollView grows by default, which would split the window in half.
        style={[
          a.border_r,
          t.atoms.border_contrast_low,
          {width: NAV_WIDTH, flexGrow: 0, flexShrink: 0},
        ]}
        contentContainerStyle={[a.p_md, a.gap_lg]}>
        {navTitle ? (
          <Text
            numberOfLines={2}
            style={[a.px_sm, a.text_md, a.font_bold, a.leading_snug]}>
            {navTitle}
          </Text>
        ) : null}
        {groups.map(group => (
          <View key={group.key} style={[a.gap_2xs]}>
            {group.label ? (
              <Text
                style={[
                  a.px_sm,
                  a.pb_2xs,
                  a.text_xs,
                  a.font_semi_bold,
                  t.atoms.text_contrast_medium,
                ]}>
                {group.label}
              </Text>
            ) : null}
            {group.items.map(item => (
              <NavItem
                key={item.key}
                item={item}
                active={item.key === selected}
                onPress={() => onSelect(item.key)}
              />
            ))}
          </View>
        ))}
      </ScrollView>
      {page}
    </View>
  )
}

function NavItem({
  item: {label, icon: Icon, destructive},
  active,
  compact = false,
  onPress,
  onActiveLayout,
}: {
  item: SettingsNavGroup<string>['items'][number]
  active: boolean
  compact?: boolean
  onPress: () => void
  onActiveLayout?: (x: number) => void
}) {
  const t = useTheme()
  const color = destructive
    ? t.palette.negative_500
    : active
      ? t.atoms.text.color
      : t.atoms.text_contrast_medium.color
  return (
    <HoverPressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityHint=""
      aria-selected={active}
      onPress={onPress}
      onLayout={
        active && onActiveLayout
          ? event => onActiveLayout(event.nativeEvent.layout.x)
          : undefined
      }
      style={({hovered, pressed}) => [
        a.flex_row,
        a.align_center,
        a.gap_sm,
        a.rounded_sm,
        a.transition_color,
        compact ? [a.px_md, a.py_sm] : [a.px_sm, {minHeight: 36}],
        active
          ? t.atoms.bg_contrast_50
          : (hovered || pressed) && t.atoms.bg_contrast_25,
      ]}>
      <Icon width={18} style={{color}} />
      <Text
        numberOfLines={1}
        style={[
          a.text_sm,
          !compact && a.flex_1,
          active ? a.font_semi_bold : a.font_medium,
          {color},
        ]}>
        {label}
      </Text>
    </HoverPressable>
  )
}

export function PageHeader({
  title,
  description,
}: {
  title: string
  description?: string
}) {
  const t = useTheme()
  return (
    <View style={[a.gap_xs]}>
      <Text style={[a.text_2xl, a.font_bold]}>{title}</Text>
      {description ? (
        <Text style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}>
          {description}
        </Text>
      ) : null}
    </View>
  )
}

/**
 * A titled card of related settings. `rows` drops the padding and puts a
 * divider between children, for lists of `SettingsRow`.
 */
export function Section({
  title,
  description,
  rows = false,
  children,
}: {
  title?: string
  description?: string
  rows?: boolean
  children: ReactNode
}) {
  const t = useTheme()
  return (
    <View style={[a.gap_sm]}>
      {title ? (
        <View style={[a.gap_2xs]}>
          <Text style={[a.text_md, a.font_semi_bold]}>{title}</Text>
          {description ? (
            <Text
              style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}>
              {description}
            </Text>
          ) : null}
        </View>
      ) : null}
      <View
        style={[
          a.rounded_md,
          t.atoms.bg_contrast_25,
          rows ? a.overflow_hidden : [a.p_lg, a.gap_lg],
        ]}>
        {rows
          ? Children.toArray(children).map((child, index) => (
              <View
                key={index}
                style={index > 0 && [a.border_t, t.atoms.border_contrast_low]}>
                {child}
              </View>
            ))
          : children}
      </View>
    </View>
  )
}

export function SettingsRow({
  leading,
  title,
  subtitle,
  onPress,
  children,
}: {
  leading?: ReactNode
  title: ReactNode
  subtitle?: string
  onPress?: () => void
  /** Controls at the end of the row. */
  children?: ReactNode
}) {
  const t = useTheme()
  const content = (
    <>
      {leading}
      <View style={[a.flex_1, a.gap_2xs]}>
        {typeof title === 'string' ? (
          <Text
            numberOfLines={1}
            title={title}
            style={[a.text_md, a.font_medium]}>
            {title}
          </Text>
        ) : (
          title
        )}
        {subtitle ? (
          <Text
            numberOfLines={1}
            title={subtitle}
            style={[a.text_sm, t.atoms.text_contrast_medium]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {children ? (
        <View style={[a.flex_row, a.align_center, a.gap_xs]}>{children}</View>
      ) : null}
    </>
  )
  const style = [
    a.flex_row,
    a.align_center,
    a.gap_md,
    a.px_lg,
    a.py_md,
    {minHeight: 56},
  ]
  if (!onPress) return <View style={style}>{content}</View>
  return (
    <HoverPressable
      accessibilityRole="button"
      onPress={onPress}
      style={({hovered, pressed}) => [
        style,
        a.transition_color,
        (hovered || pressed) && t.atoms.bg_contrast_50,
      ]}>
      {content}
    </HoverPressable>
  )
}

export function EmptyRowText({children}: {children: string}) {
  const t = useTheme()
  return (
    <Text
      style={[
        a.px_lg,
        a.py_lg,
        a.text_sm,
        a.text_center,
        t.atoms.text_contrast_medium,
      ]}>
      {children}
    </Text>
  )
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder = null,
  hint,
  multiline,
  disabled = false,
}: {
  label: string
  value: string
  onChangeText: (value: string) => void
  placeholder?: string | null
  hint?: string
  multiline?: boolean
  disabled?: boolean
}) {
  const t = useTheme()
  return (
    <View style={[disabled && {opacity: 0.5}]}>
      <TextField.LabelText>{label}</TextField.LabelText>
      <TextField.Root>
        <TextField.Input
          label={label}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          multiline={multiline}
          editable={!disabled}
        />
      </TextField.Root>
      {hint ? (
        <Text style={[a.pt_xs, a.text_xs, t.atoms.text_contrast_medium]}>
          {hint}
        </Text>
      ) : null}
    </View>
  )
}

export function ToggleRow({
  label,
  description,
  value,
  onValueChange,
}: {
  label: string
  description?: string
  value: boolean
  onValueChange: (value: boolean) => void
}) {
  const t = useTheme()
  return (
    <Toggle.Item
      name={label}
      label={label}
      value={value}
      onChange={onValueChange}
      style={[a.w_full, a.gap_md]}>
      <View style={[a.flex_1, a.gap_2xs]}>
        <Text style={[a.text_md, a.leading_snug]}>{label}</Text>
        {description ? (
          <Text
            style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}>
            {description}
          </Text>
        ) : null}
      </View>
      {/* An unticked checkbox has almost no contrast on a Section. */}
      <Toggle.Switch />
    </Toggle.Item>
  )
}

/** Select has no empty value, so an empty option travels under this name. */
const EMPTY = '__empty__'
const toSelect = (value: string) => value || EMPTY
const fromSelect = (value: string) => (value === EMPTY ? '' : value)

/**
 * One choice out of a few: segments when the labels are short enough to sit
 * side by side on a phone, a dropdown otherwise.
 */
export function ChoiceRow<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: readonly {value: T; label: string}[]
  onChange: (value: T) => void
}) {
  const letters = options.reduce((sum, option) => sum + option.label.length, 0)
  const segmented = options.length <= 4 && letters <= 30
  // SegmentedControl reports its current value when it first lays out.
  const change = (next: T) => {
    if (next !== value) onChange(next)
  }

  return (
    <View>
      <TextField.LabelText>{label}</TextField.LabelText>
      {segmented ? (
        <View style={[a.flex_row]}>
          <SegmentedControl.Root
            type="radio"
            size="small"
            label={label}
            value={value}
            onChange={change}>
            {options.map(option => (
              <SegmentedControl.Item
                key={option.value}
                value={option.value}
                label={option.label}>
                <SegmentedControl.ItemText style={[a.text_sm]}>
                  {option.label}
                </SegmentedControl.ItemText>
              </SegmentedControl.Item>
            ))}
          </SegmentedControl.Root>
        </View>
      ) : (
        <Select.Root
          value={toSelect(value)}
          onValueChange={next => change(fromSelect(next) as T)}>
          <Select.Trigger label={label}>
            <Select.ValueText />
            <Select.Icon />
          </Select.Trigger>
          <Select.Content
            label={label}
            items={options.map(option => ({
              value: toSelect(option.value),
              label: option.label,
            }))}
            renderItem={item => (
              <Select.Item value={item.value} label={item.label}>
                <Select.ItemIndicator />
                <Select.ItemText>{item.label}</Select.ItemText>
              </Select.Item>
            )}
          />
        </Select.Root>
      )}
    </View>
  )
}

export function SwatchRow({
  label,
  value,
  options,
  fieldLabels,
  testID,
  onChange,
}: {
  label: string
  testID: string
  value: string[] | undefined
  options: {label: string; colors: string[]}[]
  fieldLabels: string[]
  onChange: (colors: string[] | undefined) => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  // Keep the editor open when typing a color that happens to match a preset.
  const [editing, setEditing] = useState(false)
  const preset =
    value &&
    options.find(option =>
      option.colors.every((color, i) => color === value[i]?.toLowerCase()),
    )
  const custom = !!value && (editing || !preset)

  return (
    <View>
      <TextField.LabelText>{label}</TextField.LabelText>
      <View
        role="radiogroup"
        accessibilityLabel={label}
        accessibilityHint=""
        style={[a.flex_row, a.flex_wrap, a.align_center, a.gap_sm]}>
        <Button
          testID={`${testID}-none`}
          label={l`None`}
          role="radio"
          aria-checked={!value}
          size="tiny"
          color={value ? 'secondary' : 'primary'}
          onPress={() => {
            setEditing(false)
            onChange(undefined)
          }}>
          <ButtonText>{l`None`}</ButtonText>
        </Button>
        {options.map(option => {
          const active = !custom && option === preset
          return (
            <Pressable
              key={option.colors.join(':')}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityHint=""
              aria-checked={active}
              onPress={() => {
                setEditing(false)
                onChange(option.colors)
              }}
              style={[
                a.rounded_full,
                {
                  padding: 2,
                  borderWidth: 2,
                  borderColor: active ? t.atoms.text.color : 'transparent',
                },
              ]}>
              <View
                style={[
                  a.flex_row,
                  a.rounded_full,
                  a.overflow_hidden,
                  {width: 32, height: 32},
                ]}>
                {option.colors.map(color => (
                  <View
                    key={color}
                    style={[a.flex_1, {backgroundColor: color}]}
                  />
                ))}
                {active ? (
                  <View
                    style={[
                      a.absolute,
                      a.inset_0,
                      a.align_center,
                      a.justify_center,
                      web({pointerEvents: 'none'}),
                    ]}>
                    <CheckIcon width={16} style={{color: t.palette.white}} />
                  </View>
                ) : null}
              </View>
            </Pressable>
          )
        })}
        <Button
          testID={`${testID}-custom`}
          label={l`Custom`}
          role="radio"
          aria-checked={custom}
          size="tiny"
          color={custom ? 'primary' : 'secondary'}
          onPress={() => {
            setEditing(true)
            if (!value) onChange(options[0].colors)
          }}>
          <ButtonText>{l`Custom`}</ButtonText>
        </Button>
      </View>
      {custom && value ? (
        <View style={[a.pt_sm, a.gap_sm]}>
          {fieldLabels.map((field, i) => (
            <View key={field}>
              {fieldLabels.length > 1 ? (
                <TextField.LabelText>{field}</TextField.LabelText>
              ) : null}
              <DecorationColorField
                testID={`${testID}-${i}`}
                label={field}
                value={value[i]}
                onChange={hex => {
                  const next = [...value]
                  next[i] = hex
                  onChange(next)
                }}
              />
            </View>
          ))}
        </View>
      ) : null}
    </View>
  )
}

export function InfoRow({label, value}: {label: string; value: string}) {
  const t = useTheme()
  return (
    <View
      style={[
        a.flex_row,
        a.align_center,
        a.justify_between,
        a.gap_lg,
        a.px_lg,
        a.py_md,
      ]}>
      <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>{label}</Text>
      <Text
        selectable
        numberOfLines={1}
        title={value}
        style={[a.text_sm, a.flex_shrink]}>
        {value}
      </Text>
    </View>
  )
}

/** A round picture, or the first letter of `name` when there is none. */
export function RoundImage({
  uri,
  name,
  size = 40,
}: {
  uri: string | undefined
  name: string
  size?: number
}) {
  const t = useTheme()
  return (
    <View
      style={[
        a.rounded_full,
        a.overflow_hidden,
        a.align_center,
        a.justify_center,
        t.atoms.bg_contrast_100,
        {width: size, height: size},
      ]}>
      {uri ? (
        <Image
          source={{uri}}
          style={{width: size, height: size}}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <Text style={[a.font_bold, {fontSize: size * 0.4}]}>
          {name.slice(0, 1).toUpperCase()}
        </Text>
      )}
    </View>
  )
}

export function SaveButton({
  label,
  pending,
  onPress,
}: {
  label: string
  pending: boolean
  onPress: () => void
}) {
  return (
    <View style={[a.flex_row, a.justify_end]}>
      <Button
        label={label}
        size="small"
        color="primary"
        disabled={pending}
        onPress={onPress}>
        <ButtonText>{label}</ButtonText>
        {pending ? <ButtonIcon icon={Loader} /> : null}
      </Button>
    </View>
  )
}
