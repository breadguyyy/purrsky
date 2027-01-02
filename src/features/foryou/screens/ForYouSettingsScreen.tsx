import {useCallback, useMemo, useState} from 'react'
import {Pressable, ScrollView, View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'
import {type NativeStackScreenProps} from '@react-navigation/native-stack'

import {useGlobalLabelStrings} from '#/lib/moderation/useGlobalLabelStrings'
import {type CommonNavigatorParams} from '#/lib/routes/types'
import {
  useAlsoLikedCollapseByDefault,
  useAlsoLikedFeedEnabled,
  useSetAlsoLikedCollapseByDefault,
  useSetAlsoLikedFeedEnabled,
} from '#/state/preferences'
import {useLabelDefinitionsQuery} from '#/state/queries/preferences/moderation'
import {usePdsClient, useSession} from '#/state/session'
import * as SettingsList from '#/screens/Settings/components/SettingsList'
import * as Toast from '#/view/com/util/Toast'
import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonText} from '#/components/Button'
import * as Toggle from '#/components/forms/Toggle'
import {ChevronBottom_Stroke2_Corner0_Rounded as ChevronDownIcon} from '#/components/icons/Chevron'
import {Globe_Stroke2_Corner0_Rounded as GlobeIcon} from '#/components/icons/Globe'
import {Heart2_Stroke2_Corner0_Rounded as HeartIcon} from '#/components/icons/Heart2'
import {Mute_Stroke2_Corner0_Rounded as MuteIcon} from '#/components/icons/Mute'
import {Sparkle_Stroke2_Corner0_Rounded as SparkleIcon} from '#/components/icons/Sparkle'
import * as Layout from '#/components/Layout'
import {Text} from '#/components/Typography'
import {fyMuteAuthor} from '../api'
import {
  FORYOU_ORIGIN,
  makeReplyLabelRuleKey,
  REPLY_SORT_FEATURES,
  REPLY_SORT_PRESETS,
} from '../pure'
import {useReplyLabelRules, useToggleReplyLabelDemote} from '../state/queries'
import {
  removeMutedForYouAuthor,
  selectForYouReplySortPreset,
  setForYouAiAltTextEnabled,
  setForYouAiTranslateEnabled,
  setForYouReplySortWeight,
  setForYouShowAlignmentDot,
  setPersonalizedReplySortEnabled,
  useForYouStore,
} from '../state/store'
import {type ReplySortPresetId} from '../types'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'ForYouSettings'>

const PRESET_KEYS = Object.keys(REPLY_SORT_PRESETS) as Array<
  Exclude<ReplySortPresetId, 'custom'>
>

function SectionHeading({children}: {children: React.ReactNode}) {
  const t = useTheme()
  return (
    <View style={[a.px_xl, a.pt_sm, a.pb_2xs]}>
      <Text style={[a.text_sm, a.font_bold, t.atoms.text_contrast_medium]}>
        {children}
      </Text>
    </View>
  )
}

export function ForYouSettingsScreen(_props: Props) {
  const {t: l, i18n} = useLingui()
  const t = useTheme()
  const {hasSession} = useSession()
  const pdsClient = usePdsClient()
  const store = useForYouStore()

  const alsoLikedEnabled = useAlsoLikedFeedEnabled()
  const setAlsoLikedEnabled = useSetAlsoLikedFeedEnabled()
  const alsoLikedCollapsed = useAlsoLikedCollapseByDefault()
  const setAlsoLikedCollapsed = useSetAlsoLikedCollapseByDefault()

  const {labelDefs, labelers} = useLabelDefinitionsQuery()
  const globalLabelStrings = useGlobalLabelStrings()
  const {rulesByKey, syncStatus, syncNote} = useReplyLabelRules()
  const {mutate: toggleLabelRule} = useToggleReplyLabelDemote()
  const [showWeights, setShowWeights] = useState(
    store.replySortPreset === 'custom',
  )

  const labelRows = useMemo(() => {
    const rows: Array<{
      key: string
      labelerDid: string
      labelerName: string
      label: string
      labelName: string
    }> = []
    for (const labeler of labelers) {
      const did = labeler.creator.did
      const labelerName =
        labeler.creator.displayName || labeler.creator.handle || did
      const defs = labelDefs[did] ?? []
      for (const def of defs) {
        const locale =
          def.locales.find(loc =>
            loc.lang
              .toLowerCase()
              .startsWith(i18n.locale.toLowerCase().slice(0, 2)),
          ) ?? def.locales[0]
        const globalName =
          globalLabelStrings[def.identifier]?.name ?? def.identifier
        rows.push({
          key: makeReplyLabelRuleKey(did, def.identifier),
          labelerDid: did,
          labelerName,
          label: def.identifier,
          labelName: locale?.name || globalName,
        })
      }
    }
    return rows.slice(0, 40)
  }, [labelers, labelDefs, globalLabelStrings, i18n.locale])

  const handleUnmute = useCallback(
    async (did: string, handle?: string) => {
      try {
        await fyMuteAuthor(pdsClient, did, false)
        removeMutedForYouAuthor(did)
        Toast.show(l`Unmuted ${handle ? `@${handle}` : did} in For You`)
      } catch (err) {
        Toast.show(
          err instanceof Error
            ? err.message
            : l`Could not unmute author in For You`,
          'error',
        )
      }
    },
    [pdsClient, l],
  )

  return (
    <Layout.Screen testID="forYouSettingsScreen">
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content>
          <Layout.Header.TitleText>
            <Trans>For You settings</Trans>
          </Layout.Header.TitleText>
        </Layout.Header.Content>
        <Layout.Header.Slot />
      </Layout.Header.Outer>

      <ScrollView>
        <SettingsList.Container>
          <SectionHeading>
            <Trans>Also liked</Trans>
          </SectionHeading>
          <Toggle.Item
            name="fy_also_liked_feed"
            label={l`Show "Also liked" recommendations under post replies`}
            value={alsoLikedEnabled}
            onChange={value => setAlsoLikedEnabled(value)}>
            <SettingsList.Item>
              <SettingsList.ItemIcon icon={HeartIcon} />
              <SettingsList.ItemText>
                <Trans>Show "Also liked" under replies</Trans>
              </SettingsList.ItemText>
              <Toggle.Platform />
            </SettingsList.Item>
          </Toggle.Item>
          <Toggle.Item
            name="fy_also_liked_collapse"
            label={l`Collapse "Also liked" by default`}
            value={alsoLikedCollapsed}
            onChange={value => setAlsoLikedCollapsed(value)}>
            <SettingsList.Item>
              <SettingsList.ItemIcon icon={ChevronDownIcon} />
              <SettingsList.ItemText>
                <Trans>Collapse "Also liked" by default</Trans>
              </SettingsList.ItemText>
              <Toggle.Platform />
            </SettingsList.Item>
          </Toggle.Item>

          <SettingsList.Divider />

          <SectionHeading>
            <Trans>Smart reply sorting</Trans>
          </SectionHeading>
          <Toggle.Item
            name="fy_reply_sort_enabled"
            label={l`Sort Top replies using For You`}
            value={store.personalizedReplySortEnabled}
            onChange={value => setPersonalizedReplySortEnabled(value)}>
            <SettingsList.Item>
              <SettingsList.ItemIcon icon={SparkleIcon} />
              <SettingsList.ItemText>
                <Trans>Sort Top replies with For You</Trans>
              </SettingsList.ItemText>
              <Toggle.Platform />
            </SettingsList.Item>
          </Toggle.Item>
          <Toggle.Item
            name="fy_alignment_dot"
            label={l`Show taste alignment dot`}
            value={store.showAlignmentDot}
            onChange={value => setForYouShowAlignmentDot(value)}>
            <SettingsList.Item>
              <SettingsList.ItemText>
                <Trans>Show alignment dot</Trans>
              </SettingsList.ItemText>
              <Toggle.Platform />
            </SettingsList.Item>
          </Toggle.Item>

          <View style={[a.px_xl, a.py_sm, a.gap_sm]}>
            <Text style={[a.text_xs, a.font_semi_bold, t.atoms.text_contrast_medium]}>
              <Trans>Preset</Trans>
            </Text>
            <View style={[a.flex_row, a.flex_wrap, a.gap_xs]}>
              {PRESET_KEYS.map(presetKey => {
                const active = store.replySortPreset === presetKey
                return (
                  <Pressable
                    key={presetKey}
                    accessibilityRole="button"
                    accessibilityState={{selected: active}}
                    onPress={() => selectForYouReplySortPreset(presetKey)}
                    style={[
                      a.px_md,
                      a.py_xs,
                      a.rounded_full,
                      a.border,
                      active
                        ? {
                            backgroundColor: t.palette.primary_500,
                            borderColor: t.palette.primary_500,
                          }
                        : [t.atoms.bg_contrast_25, t.atoms.border_contrast_low],
                    ]}>
                    <Text
                      style={[
                        a.text_xs,
                        a.font_semi_bold,
                        active ? {color: '#fff'} : t.atoms.text,
                      ]}>
                      {REPLY_SORT_PRESETS[presetKey].label}
                    </Text>
                  </Pressable>
                )
              })}
              <Pressable
                accessibilityRole="button"
                onPress={() => setShowWeights(v => !v)}
                style={[
                  a.px_md,
                  a.py_xs,
                  a.rounded_full,
                  a.border,
                  store.replySortPreset === 'custom'
                    ? {
                        backgroundColor: t.palette.primary_500,
                        borderColor: t.palette.primary_500,
                      }
                    : [t.atoms.bg_contrast_25, t.atoms.border_contrast_low],
                ]}>
                <Text
                  style={[
                    a.text_xs,
                    a.font_semi_bold,
                    store.replySortPreset === 'custom'
                      ? {color: '#fff'}
                      : t.atoms.text,
                  ]}>
                  {showWeights ? l`Hide weights` : l`Fine-tune weights`}
                </Text>
              </Pressable>
            </View>

            {showWeights && (
              <View style={[a.gap_sm, a.pt_sm]}>
                {REPLY_SORT_FEATURES.map(feat => {
                  const current = store.replySortWeights[feat.key] ?? 0
                  const dec = () =>
                    setForYouReplySortWeight(
                      feat.key,
                      Math.max(feat.min, current - feat.step),
                    )
                  const inc = () =>
                    setForYouReplySortWeight(
                      feat.key,
                      Math.min(feat.max, current + feat.step),
                    )
                  return (
                    <View
                      key={feat.key}
                      style={[
                        a.flex_row,
                        a.align_center,
                        a.justify_between,
                        a.gap_sm,
                      ]}>
                      <Text style={[a.text_xs, t.atoms.text, a.flex_1]}>
                        {feat.label}
                      </Text>
                      <View style={[a.flex_row, a.align_center, a.gap_xs]}>
                        <Button
                          label={l`Decrease ${feat.label}`}
                          size="tiny"
                          color="secondary"
                          variant="outline"
                          onPress={dec}>
                          <ButtonText>−</ButtonText>
                        </Button>
                        <Text
                          style={[
                            a.text_xs,
                            a.font_semi_bold,
                            t.atoms.text,
                            {minWidth: 44, textAlign: 'center'},
                          ]}>
                          {current.toFixed(2)}
                        </Text>
                        <Button
                          label={l`Increase ${feat.label}`}
                          size="tiny"
                          color="secondary"
                          variant="outline"
                          onPress={inc}>
                          <ButtonText>+</ButtonText>
                        </Button>
                      </View>
                    </View>
                  )
                })}
              </View>
            )}
          </View>

          <SettingsList.Divider />

          <SectionHeading>
            <Trans>Demote replies by label</Trans>
          </SectionHeading>
          <View style={[a.px_xl, a.pb_xs]}>
            <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
              {syncStatus === 'pds'
                ? l`Synced to your PDS Personal Space (club.foryou.preferences)`
                : syncNote || l`Saved locally`}
            </Text>
          </View>
          {labelRows.length === 0 ? (
            <View style={[a.px_xl, a.py_sm]}>
              <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                <Trans>Subscribe to labelers to demote matching replies.</Trans>
              </Text>
            </View>
          ) : (
            labelRows.map(row => {
              const demoted = rulesByKey.has(row.key)
              return (
                <Toggle.Item
                  key={row.key}
                  name={`fy_label_${row.key}`}
                  label={l`Demote ${row.labelName} from ${row.labelerName}`}
                  value={demoted}
                  onChange={val =>
                    toggleLabelRule({
                      labelerDid: row.labelerDid,
                      label: row.label,
                      labelName: row.labelName,
                      labelerName: row.labelerName,
                      demote: val,
                    })
                  }>
                  <SettingsList.Item>
                    <SettingsList.ItemText>
                      {`${row.labelName} · ${row.labelerName}`}
                    </SettingsList.ItemText>
                    <Toggle.Platform />
                  </SettingsList.Item>
                </Toggle.Item>
              )
            })
          )}

          <SettingsList.Divider />

          <SectionHeading>
            <Trans>Muted authors in For You</Trans>
          </SectionHeading>
          {store.mutedAuthors.length === 0 ? (
            <View style={[a.px_xl, a.py_xs]}>
              <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                <Trans>No authors muted from Purrskyyy yet.</Trans>
              </Text>
            </View>
          ) : (
            store.mutedAuthors.map(author => (
              <SettingsList.Item key={author.did}>
                <SettingsList.ItemIcon icon={MuteIcon} />
                <SettingsList.ItemText>
                  {author.handle ? `@${author.handle}` : author.did}
                </SettingsList.ItemText>
                {hasSession && (
                  <Button
                    label={l`Unmute`}
                    size="tiny"
                    color="secondary"
                    variant="outline"
                    onPress={() => void handleUnmute(author.did, author.handle)}>
                    <ButtonText>
                      <Trans>Unmute</Trans>
                    </ButtonText>
                  </Button>
                )}
              </SettingsList.Item>
            ))
          )}
          <SettingsList.LinkItem
            to={`${FORYOU_ORIGIN}/profile/mutes`}
            label={l`Manage full mute list on foryou.club`}>
            <SettingsList.ItemIcon icon={GlobeIcon} />
            <SettingsList.ItemText>
              <Trans>Full mute list on foryou.club</Trans>
            </SettingsList.ItemText>
          </SettingsList.LinkItem>

          <SettingsList.Divider />

          <SectionHeading>
            <Trans>For You Turbo AI perks</Trans>
          </SectionHeading>
          <Toggle.Item
            name="fy_ai_translate"
            label={l`Show AI Post Translation in post menu`}
            value={store.aiTranslateEnabled}
            onChange={value => setForYouAiTranslateEnabled(value)}>
            <SettingsList.Item>
              <SettingsList.ItemIcon icon={SparkleIcon} />
              <SettingsList.ItemText>
                <Trans>AI post translation (Turbo)</Trans>
              </SettingsList.ItemText>
              <Toggle.Platform />
            </SettingsList.Item>
          </Toggle.Item>
          <Toggle.Item
            name="fy_ai_alt_text"
            label={l`Show AI Alt Text button in composer`}
            value={store.aiAltTextEnabled}
            onChange={value => setForYouAiAltTextEnabled(value)}>
            <SettingsList.Item>
              <SettingsList.ItemIcon icon={SparkleIcon} />
              <SettingsList.ItemText>
                <Trans>AI alt text in composer (Turbo)</Trans>
              </SettingsList.ItemText>
              <Toggle.Platform />
            </SettingsList.Item>
          </Toggle.Item>

          <SettingsList.Divider />

          <SectionHeading>
            <Trans>Server-side For You settings (web)</Trans>
          </SectionHeading>
          <SettingsList.Item>
            <Admonition type="info" style={[a.flex_1]}>
              <Trans>
                Exclude/mix follows or lists, politics filtering, min/max likes,
                post age limits, auto-mute strikes, the Like-Graph map, People
                to Follow, and Liked/Seen search do not have public XRPC
                endpoints yet and are managed on foryou.club.
              </Trans>
            </Admonition>
          </SettingsList.Item>
          <SettingsList.LinkItem
            to={`${FORYOU_ORIGIN}/profile`}
            label={l`Open For You profile and feed filters`}>
            <SettingsList.ItemIcon icon={GlobeIcon} />
            <SettingsList.ItemText>
              <Trans>Feed filters & profile</Trans>
            </SettingsList.ItemText>
          </SettingsList.LinkItem>
          <SettingsList.LinkItem
            to={`${FORYOU_ORIGIN}/explore`}
            label={l`Open Like-Graph Explorer`}>
            <SettingsList.ItemIcon icon={GlobeIcon} />
            <SettingsList.ItemText>
              <Trans>Like-Graph Explorer</Trans>
            </SettingsList.ItemText>
          </SettingsList.LinkItem>
          <SettingsList.LinkItem
            to={`${FORYOU_ORIGIN}/follow`}
            label={l`Open People to Follow`}>
            <SettingsList.ItemIcon icon={GlobeIcon} />
            <SettingsList.ItemText>
              <Trans>People to Follow</Trans>
            </SettingsList.ItemText>
          </SettingsList.LinkItem>
          <SettingsList.LinkItem
            to={`${FORYOU_ORIGIN}/search`}
            label={l`Open Liked and Seen search`}>
            <SettingsList.ItemIcon icon={GlobeIcon} />
            <SettingsList.ItemText>
              <Trans>Liked & Seen search</Trans>
            </SettingsList.ItemText>
          </SettingsList.LinkItem>
          <SettingsList.LinkItem
            to={`${FORYOU_ORIGIN}/turbo`}
            label={l`Open For You Turbo`}>
            <SettingsList.ItemIcon icon={SparkleIcon} />
            <SettingsList.ItemText>
              <Trans>For You Turbo</Trans>
            </SettingsList.ItemText>
          </SettingsList.LinkItem>
        </SettingsList.Container>
      </ScrollView>
    </Layout.Screen>
  )
}
